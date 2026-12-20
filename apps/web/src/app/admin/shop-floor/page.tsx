"use client";

import * as React from "react";
import Link from "next/link";
import {
  onlineManager,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowLeftRight,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  History,
  Image as ImageIcon,
  Layers,
  Maximize2,
  Minimize2,
  RefreshCw,
  ScanLine,
  Volume2,
  VolumeX,
} from "lucide-react";

import { getRecentScanLogs, getWoodWorkstations, processShopFloorScan } from "@/lib/api";
import { ApiException } from "@/lib/api-error-messages";
import { useAuthStore } from "@/lib/auth-store";
import {
  SCAN_NETWORK_UNKNOWN_OUTCOME_MESSAGE,
  SCAN_OFFLINE_UNSENT_MESSAGE,
  ScanClientPreconditionError,
  createWorkshopScanSessionBinding,
  resolveWorkshopOperatorIdentity,
  useKioskOperatorStore,
  type WorkshopScanSessionBinding,
} from "@/lib/kiosk-operator-store";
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
import { KioskOperatorSwitchBar } from "@/components/wood/station-tablet/KioskOperatorSwitchBar";
import { StationHistoryPanel } from "@/components/wood/station-tablet/StationHistoryPanel";
import { StationToolsStrip } from "./_components/station-tools-strip";
import { Button } from "@/components/ui/button";
import { useKardoDesignMode } from "@/components/design-preview/use-kardo-design-mode";
import {
  KardoCodeChip,
  KardoPageHeader,
  KardoPanel,
  KardoStatusPill,
  humanizeWorkshopAction,
} from "@/components/kardo-ds";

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
  const isProposed = useKardoDesignMode() === "proposed";
  const queryClient = useQueryClient();
  const currentUser = useAuthStore((s) => s.user);
  const kioskState = useKioskOperatorStore();
  const [nowMs, setNowMs] = React.useState(() => Date.now());
  React.useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const operatorIdentity = resolveWorkshopOperatorIdentity({
    user: currentUser,
    kioskState,
    nowMs,
  });

  const [stationCode, setStationCode] = React.useState("SAW");
  const [showAllStations, setShowAllStations] = React.useState(false);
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
    networkMode: "always",
    retry: false,
    mutationFn: async (vars: {
      barcode: string;
      stationCode: string;
      operatorName?: string;
      sessionBinding: WorkshopScanSessionBinding;
    }) => {
      if (
        !onlineManager.isOnline() ||
        (typeof navigator !== "undefined" && navigator.onLine === false)
      ) {
        throw new ScanClientPreconditionError(
          "SCAN_OFFLINE_UNSENT",
          SCAN_OFFLINE_UNSENT_MESSAGE,
        );
      }
      return processShopFloorScan(
        {
          barcode: vars.barcode,
          stationCode: vars.stationCode,
          operatorName: vars.operatorName,
        },
        { sessionBinding: vars.sessionBinding },
      );
    },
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
    onError: (err: unknown) => {
      if (soundEnabled) playScanSound(false);
      if (err instanceof ScanClientPreconditionError) {
        const titleByCode: Record<ScanClientPreconditionError["code"], string> = {
          SCAN_OFFLINE_UNSENT: "ارتباط با سرور قطع است",
          SCAN_SESSION_CHANGED: "تغییر نشست یا اپراتور پیش از ارسال",
          OPERATOR_TOKEN_EXPIRED: "انقضای اعتبار پین اپراتور",
          MISSING_OPERATOR_IDENTITY: "هویت اپراتور نامعتبر",
        };
        setLastResult({
          success: false,
          title: titleByCode[err.code],
          message: err.message,
        });
        setBarcodeInput("");
        if (err.code !== "SCAN_OFFLINE_UNSENT" && onlineManager.isOnline()) {
          queryClient.invalidateQueries({ queryKey: ["shop-floor-scans"] });
        }
        barcodeInputRef.current?.focus({ preventScroll: true });
        return;
      }

      if (err instanceof ApiException) {
        setLastResult({
          success: false,
          title: "خطا در اسکن بارکد",
          message: err.message || "بارکد در سیستم پیدا نشد یا معتبر نیست.",
        });
        setBarcodeInput("");
        if (onlineManager.isOnline()) {
          queryClient.invalidateQueries({ queryKey: ["shop-floor-scans"] });
        }
        barcodeInputRef.current?.focus({ preventScroll: true });
        return;
      }

      setLastResult({
        success: false,
        title: "نتیجه ثبت اسکن نامعلوم است",
        message: SCAN_NETWORK_UNKNOWN_OUTCOME_MESSAGE,
      });
      setBarcodeInput("");
      barcodeInputRef.current?.focus({ preventScroll: true });
    },
  });

  const submitBarcodeScan = (rawBarcode: string) => {
    const trimmed = rawBarcode.trim();
    if (!trimmed) return;
    const liveAuth = useAuthStore.getState();
    const liveUser = liveAuth.user;
    const liveKiosk = useKioskOperatorStore.getState();
    const liveIdentity = resolveWorkshopOperatorIdentity({
      user: liveUser,
      kioskState: liveKiosk,
      nowMs: Date.now(),
    });
    if (liveIdentity.status !== "valid") {
      if (liveIdentity.status === "expired") {
        liveKiosk.markExpired(liveUser?.id ?? null);
      }
      if (soundEnabled) playScanSound(false);
      setLastResult({
        success: false,
        title:
          liveIdentity.status === "expired"
            ? "انقضای اعتبار پین اپراتور"
            : "هویت اپراتور نامعتبر",
        message: liveIdentity.message,
      });
      return;
    }
    const sessionBinding = createWorkshopScanSessionBinding({
      authState: liveAuth,
      kioskState: liveKiosk,
      source: liveIdentity.source,
    });
    scanMutation.mutate({
      barcode: trimmed,
      stationCode,
      operatorName: liveIdentity.name,
      sessionBinding,
    });
  };

  const handleBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitBarcodeScan(barcodeInput);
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

  // ایستگاه‌های دارای صف فعال + ایستگاه انتخاب‌شده برای نوار سریع بالای اسکنر
  const quickStations = React.useMemo(() => {
    const active = stations.filter(
      (st) => (st.queuedPartsCount ?? 0) > 0 || (st.queuedOrdersCount ?? 0) > 0,
    );
    const merged = [...active];
    if (
      currentStation &&
      !merged.some(
        (s) =>
          normalizeWorkshopStationCode(s.code) ===
          normalizeWorkshopStationCode(currentStation.code),
      )
    ) {
      merged.unshift(currentStation);
    }
    return merged.length > 0 ? merged : stations.slice(0, 6);
  }, [stations, currentStation]);

  if (isProposed) {
    const activeStationCode = normalizeWorkshopStationCode(stationCode) || "SAW";
    return (
      <div dir="rtl" className="w-full max-w-[1440px] mx-auto space-y-3">
        <KardoPageHeader
          section="کارگاه و تولید"
          title="اسکن و ثبت کار ایستگاه"
          icon={ScanLine}
          badge={
            <KardoStatusPill
              tone="brand"
              label={currentStation?.name || stationLabelFa(stationCode)}
            />
          }
          actions={
            <div className="flex flex-wrap items-center gap-1.5">
              <KioskOperatorSwitchBar />
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-8"
                onClick={() => setSoundEnabled(!soundEnabled)}
                title={soundEnabled ? "صدای تأیید فعال" : "صدا خاموش"}
                aria-label={soundEnabled ? "خاموش‌کردن صدای تأیید" : "روشن‌کردن صدای تأیید"}
              >
                {soundEnabled ? (
                  <Volume2 className="size-3.5 text-emerald-600" />
                ) : (
                  <VolumeX className="size-3.5 text-muted-foreground" />
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-8 hidden sm:inline-flex"
                onClick={toggleFullScreen}
                title={isFullscreen ? "خروج از تمام‌صفحه" : "تمام‌صفحه تبلت"}
                aria-label="تغییر حالت تمام‌صفحه"
              >
                {isFullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
              </Button>
            </div>
          }
          primaryAction={
            <Button asChild size="sm" className="h-8 gap-1.5 text-xs font-semibold">
              <Link href={`/admin/wood-industry/station?station=${encodeURIComponent(activeStationCode)}`}>
                <ArrowLeftRight className="size-3.5" />
                <span>صف ایستگاه و تحویل</span>
              </Link>
            </Button>
          }
        />

        {/* نوار تک‌سطری انتخاب سریع ایستگاه (صف‌های فعال در اولویت) */}
        <div className="rounded-[12px] border border-border bg-card p-2 shadow-xs space-y-2">
          <div className="flex items-center gap-2">
            <div
              role="radiogroup"
              aria-label="انتخاب ایستگاه کاری"
              className="flex flex-1 items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {quickStations.map((st) => {
                const isSelected =
                  normalizeWorkshopStationCode(stationCode) ===
                  normalizeWorkshopStationCode(st.code);
                const queueParts = st.queuedPartsCount ?? 0;
                const queueOrders = st.queuedOrdersCount ?? 0;
                const qCount = queueParts || queueOrders;
                return (
                  <button
                    key={st.code}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => {
                      if (typeof navigator !== "undefined" && navigator.vibrate) {
                        navigator.vibrate(40);
                      }
                      setStationCode(st.code);
                    }}
                    className={cn(
                      "inline-flex h-9 shrink-0 items-center gap-2 rounded-[8px] border px-3 text-xs font-semibold transition-colors cursor-pointer select-none",
                      isSelected
                        ? "border-primary bg-primary text-primary-foreground shadow-xs"
                        : "border-border bg-muted/40 text-foreground hover:border-primary/40 hover:bg-primary/5",
                    )}
                  >
                    <span>{st.name}</span>
                    {qCount > 0 && (
                      <span
                        className={cn(
                          "rounded-[5px] px-1.5 py-0.5 text-[10.5px] font-bold tabular-nums",
                          isSelected
                            ? "bg-white/20 text-white"
                            : "bg-primary/12 text-[#0B5550] dark:text-[#5EEAD4]",
                        )}
                      >
                        {toFa(qCount)} {queueParts > 0 ? "قطعه" : "سفارش"}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowAllStations((v) => !v)}
              aria-expanded={showAllStations}
              className="h-9 shrink-0 gap-1.5 text-xs font-medium"
            >
              <Layers className="size-3.5 text-primary" />
              <span className="hidden sm:inline">همه ایستگاه‌ها</span>
              <span className="tabular-nums">({toFa(stations.length)})</span>
              {showAllStations ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
            </Button>
          </div>

          {showAllStations && (
            <div className="grid grid-cols-2 gap-1.5 border-t border-border pt-2 sm:grid-cols-4 lg:grid-cols-8">
              {stations.map((st) => {
                const isSelected =
                  normalizeWorkshopStationCode(stationCode) ===
                  normalizeWorkshopStationCode(st.code);
                const queueParts = st.queuedPartsCount ?? 0;
                const queueOrders = st.queuedOrdersCount ?? 0;
                const qCount = queueParts || queueOrders;
                return (
                  <button
                    key={st.code}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      setStationCode(st.code);
                      setShowAllStations(false);
                    }}
                    className={cn(
                      "flex min-h-[48px] flex-col items-start justify-center gap-0.5 rounded-[8px] border px-2.5 py-1.5 text-start text-xs transition-colors cursor-pointer",
                      isSelected
                        ? "border-primary bg-primary/10 text-[#0B5550] dark:text-[#5EEAD4] font-bold"
                        : "border-border bg-background hover:border-primary/40",
                    )}
                  >
                    <span className="truncate w-full font-semibold">{st.name}</span>
                    <span className="text-[10.5px] text-muted-foreground tabular-nums">
                      {qCount > 0 ? `${toFa(qCount)} در صف` : "بدون صف"}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* فضای اصلی: کنسول اسکن بلافاصله در بالا + فید زنده */}
        {operatorIdentity.status !== "valid" && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-[12px] border border-rose-600/40 bg-rose-600/10 p-3 text-xs font-medium text-rose-900 dark:text-rose-200"
          >
            <AlertCircle className="size-4 shrink-0 mt-0.5 text-rose-600" />
            <span>{operatorIdentity.message}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-3">
            <KardoPanel
              icon={ScanLine}
              title={`اسکن قطعه در «${currentStation?.name || stationLabelFa(stationCode)}»`}
              subtitle="اسکن با بارکدخوان دستی، دوربین گوشی یا ورود کد قطعه"
              badge={
                currentStation?.queuedPartsCount ? (
                  <KardoStatusPill
                    tone="info"
                    label={`${toFa(currentStation.queuedPartsCount)} قطعه در صف`}
                  />
                ) : undefined
              }
            >
              <form onSubmit={handleBarcodeSubmit} className="space-y-3">
                <Input
                  ref={barcodeInputRef}
                  value={barcodeInput}
                  onChange={(e) => setBarcodeInput(e.target.value)}
                  dir="ltr"
                  aria-label="بارکد قطعه یا سفارش"
                  placeholder="بارکد قطعه را اسکن یا تایپ کنید..."
                  className="h-14 rounded-[10px] border-2 border-primary/45 bg-muted/40 text-center font-mono text-[17px] font-bold tracking-wider focus-visible:border-primary"
                />

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <Button
                    type="button"
                    onClick={() => setIsCameraOpen(true)}
                    className="h-11 gap-2 bg-emerald-700 text-white hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 font-semibold"
                  >
                    <Camera className="size-4" />
                    <span>اسکن با دوربین</span>
                  </Button>

                  <Button
                    type="submit"
                    disabled={!barcodeInput.trim() || scanMutation.isPending}
                    className="h-11 gap-2 font-semibold"
                  >
                    <CheckCircle2 className="size-4" />
                    <span>
                      {scanMutation.isPending ? "در حال ثبت..." : "تأیید اسکن دستی"}
                    </span>
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setIsPhotoOpen(true)}
                    className="h-11 gap-2 font-semibold"
                  >
                    <ImageIcon className="size-4 text-primary" />
                    <span>ثبت عکس قطعه</span>
                  </Button>
                </div>
              </form>
            </KardoPanel>

            {lastResult && (
              <div
                role={lastResult.success ? "status" : "alert"}
                className={cn(
                  "rounded-[12px] border p-3.5 shadow-xs",
                  lastResult.success
                    ? "border-emerald-600/35 bg-emerald-600/10 text-emerald-900 dark:text-emerald-200"
                    : "border-rose-600/35 bg-rose-600/10 text-rose-900 dark:text-rose-200",
                )}
              >
                <div className="flex items-start gap-2.5">
                  {lastResult.success ? (
                    <CheckCircle2 className="size-5 shrink-0 mt-0.5 text-emerald-600" />
                  ) : (
                    <AlertCircle className="size-5 shrink-0 mt-0.5 text-rose-600" />
                  )}
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="text-sm font-bold">{lastResult.title}</div>
                    <p className="text-xs leading-relaxed">{lastResult.message}</p>
                    {lastResult.partName && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs">
                        <KardoStatusPill tone="neutral" dot={false} label={`قطعه: ${lastResult.partName}`} />
                        {lastResult.dimensions && (
                          <KardoCodeChip value={lastResult.dimensions} copyable={false} maxLen={28} />
                        )}
                        {lastResult.orderCode && (
                          <KardoCodeChip value={lastResult.orderCode} maxLen={16} />
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            <StationToolsStrip
              stationCode={stationCode}
              workstationId={currentStation?.workstationId}
              machineCodes={currentStation?.machineCodes}
            />
          </div>

          <div className="lg:col-span-5">
            <KardoPanel
              noPadding
              title={
                <div
                  role="tablist"
                  aria-label="نمای فید کارگاه"
                  className="inline-flex rounded-[8px] border border-border bg-muted p-0.5"
                >
                  <button
                    type="button"
                    role="tab"
                    data-state={feedMode === "scans" ? "active" : "inactive"}
                    aria-selected={feedMode === "scans"}
                    onClick={() => setFeedMode("scans")}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer",
                      feedMode === "scans"
                        ? "bg-card text-foreground shadow-2xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <Clock className="size-3.5 text-primary" />
                    <span>اسکن‌های زنده</span>
                    <span className="rounded bg-primary/12 px-1.5 py-0.2 text-[10px] font-bold text-[#0B5550] dark:text-[#5EEAD4] tabular-nums">
                      {toFa(scanLogs.length)}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    data-state={feedMode === "history" ? "active" : "inactive"}
                    aria-selected={feedMode === "history"}
                    onClick={() => setFeedMode("history")}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer",
                      feedMode === "history"
                        ? "bg-card text-foreground shadow-2xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <History className="size-3.5 text-emerald-600" />
                    <span>تاریخچه ایستگاه</span>
                  </button>
                </div>
              }
              headerAction={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  onClick={() => refetch()}
                  title="به‌روزرسانی فید"
                  aria-label="به‌روزرسانی فید اسکن‌ها"
                >
                  <RefreshCw className={cn("size-3.5", isLoading && "animate-spin")} />
                </Button>
              }
            >
              {feedMode === "history" ? (
                <div className="max-h-[540px] overflow-y-auto p-3">
                  <StationHistoryPanel
                    stationCode={activeStationCode}
                    stationName={currentStation?.name || stationLabelFa(stationCode)}
                    compact
                  />
                </div>
              ) : (
                <div className="max-h-[540px] divide-y divide-border overflow-y-auto">
                  {isLoading || scansError ? (
                    <p className="p-5 text-xs text-muted-foreground" role="status">
                      {scansError
                        ? "دریافت رویدادها ممکن نشد. دوباره تازه‌سازی کنید."
                        : "در حال دریافت رویدادها..."}
                    </p>
                  ) : scanLogs.length === 0 ? (
                    <div className="py-12 text-center text-xs text-muted-foreground flex flex-col items-center gap-2">
                      <ScanLine className="size-7 opacity-40" />
                      <span>هنوز اسکن جدیدی در کارگاه ثبت نشده است.</span>
                    </div>
                  ) : (
                    scanLogs.map((log) => {
                      const actionInfo = humanizeWorkshopAction(log.action);
                      return (
                        <div
                          key={log.id}
                          className="p-3 space-y-1.5 hover:bg-primary/[0.03] transition-colors"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <KardoCodeChip value={log.barcode} maxLen={14} />
                              <StationChip code={log.stationCode} size="sm" short />
                            </div>
                            <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                              {faDate(log.scannedAt)}
                            </span>
                          </div>
                          <div>
                            <KardoStatusPill tone={actionInfo.tone} label={actionInfo.label} />
                          </div>
                          <div className="flex items-center justify-between text-[11.5px] text-muted-foreground pt-0.5">
                            <span>
                              همکار:{" "}
                              <strong className="font-semibold text-foreground">
                                {log.operatorName}
                              </strong>
                            </span>
                            {log.productionOrder?.code && (
                              <span className="font-mono text-[11px]" dir="ltr">
                                سفارش: {log.productionOrder.code}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </KardoPanel>
          </div>
        </div>

        <MobileBarcodeCameraDialog
          open={isCameraOpen}
          onOpenChange={setIsCameraOpen}
          stationName={stationLabelFa(currentStation?.code || stationCode)}
          onScan={(scannedCode) => {
            setBarcodeInput(scannedCode);
            submitBarcodeScan(scannedCode);
          }}
        />

        <StagePhotoUploadDialog
          open={isPhotoOpen}
          onOpenChange={setIsPhotoOpen}
          stationName={stationLabelFa(currentStation?.code || stationCode)}
          orderCode={lastResult?.orderCode}
        />
      </div>
    );
  }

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
      {operatorIdentity.status !== "valid" && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[12px] border border-[#d70015]/35 bg-[#d70015]/10 p-3 text-[13px] font-medium text-[#b80012] dark:text-[#ff6961]"
        >
          <AlertCircle className="size-5 shrink-0 mt-0.5" />
          <span>{operatorIdentity.message}</span>
        </div>
      )}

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

              <KioskOperatorSwitchBar />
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
          submitBarcodeScan(scannedCode);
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
