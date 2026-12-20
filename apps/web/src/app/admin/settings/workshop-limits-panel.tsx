"use client";

import * as React from "react";
import {
  type EdgeBanderLimits,
  type PaintBoothLimit,
  type SawLimits,
  type StandardsDiffEntry,
  type VeneerPressLimit,
  type WorkshopStandards,
  initialWorkshopStandards,
  previewStandardsDiff,
} from "@warehouse-os/wood-engine";
import {
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  History,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import {
  calibrateWorkshopEngineeringSettings,
  getWorkshopEngineeringSettings,
  isRevisionConflictError,
  updateWorkshopEngineeringSettings,
  type WorkshopEngineeringSettingsResponse,
} from "@/lib/studio-free-entry-api";
import { cn } from "@/lib/utils";
import {
  type MachineEntryRecord,
  type MachinePreset,
  WorkshopMachineTable,
} from "./workshop-machine-table";

type SubTabId = "machines" | "stations" | "engineering";

const CNC_PRESETS: readonly MachinePreset[] = [
  { id: "cnc_main", labelFa: "CNC اصلی ۳۰×۲۱", widthMm: 3000, heightMm: 2100, allowRotation: true },
  { id: "cnc_4020", labelFa: "CNC جامبو ۴۰×۲۰", widthMm: 4000, heightMm: 2000, allowRotation: true },
];

const VACUUM_PRESETS: readonly MachinePreset[] = [
  { id: "vac_2513", labelFa: "وکیوم ۲۵×۱۳", widthMm: 2500, heightMm: 1300, oversizePerSideMm: 5, allowRotation: false },
  { id: "vac_3014", labelFa: "وکیوم ۳۰×۱۴", widthMm: 3000, heightMm: 1400, oversizePerSideMm: 5, allowRotation: false },
];

const VENEER_PRESETS: readonly MachinePreset[] = [
  { id: "veneer_2513", labelFa: "پرس روکش ۲۵×۱۳", widthMm: 2500, heightMm: 1300, oversizePerSideMm: 10, allowRotation: true, pressType: "HOT" },
  { id: "veneer_3014", labelFa: "پرس روکش ۳۰×۱۴", widthMm: 3000, heightMm: 1400, oversizePerSideMm: 10, allowRotation: true, pressType: "HOT" },
];

const SHEET_PRESETS: readonly MachinePreset[] = [
  { id: "MDF_3660_1830", labelFa: "ورق جامبو ۳۶۶×۱۸۳", widthMm: 3660, heightMm: 1830, trimMm: 10, allowRotation: true },
  { id: "MDF_2440_1220", labelFa: "ورق استاندارد ۲۴۴×۱۲۲", widthMm: 2440, heightMm: 1220, trimMm: 10, allowRotation: true },
  { id: "MDF_2800_2070", labelFa: "ورق اتریشی ۲۸۰×۲۰۷", widthMm: 2800, heightMm: 2070, trimMm: 10, allowRotation: true },
];

const PAINT_PRESETS: readonly MachinePreset[] = [
  { id: "paint_main", labelFa: "کابین رنگ ۳۰×۱۵", widthMm: 3000, heightMm: 1500, oversizePerSideMm: 0, allowRotation: true },
];

function formatDiffPathFa(path: string): string {
  if (path.includes("cncBedLimits")) return "دستگاه‌های CNC";
  if (path.includes("vacuumBedLimits")) return "دستگاه‌های وکیوم";
  if (path.includes("veneerPressLimits")) return "دستگاه‌های پرس روکش";
  if (path.includes("paintBoothLimits")) return "کابین‌های رنگ";
  if (path.includes("sheetLimits")) return "ورق‌های استاندارد";
  if (path.includes("sawLimits") || path.includes("sawKerfMm")) return "محدودیت اره پنل‌بر";
  if (path.includes("edgeBanderLimits")) return "محدودیت لبه‌چسبان";
  if (path.includes("molderPlanerLimits")) return "محدودیت رنده و مولدر";
  if (path.includes("materialLimits")) return "محدودیت متریال و خمش";
  if (path.includes("calibration")) return "وضعیت کالیبراسیون";
  return "استاندارد مهندسی";
}

function cleanOptionalRecord<T extends Record<string, unknown>>(obj: T | undefined): T | undefined {
  if (!obj) return undefined;
  const next: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && v !== "") next[k] = v;
  }
  return Object.keys(next).length > 0 ? (next as T) : undefined;
}

export type WorkshopLimitsStationFilter =
  | "CNC"
  | "VACUUM"
  | "VENEER_PRESS"
  | "PAINT"
  | "SAW"
  | "EDGE"
  | "MOLDER"
  | "ENGINEERING";

export interface WorkshopLimitsSettingsPanelProps {
  stationFilter?: WorkshopLimitsStationFilter | null;
  compact?: boolean;
  onSavedStandards?: (standards: WorkshopStandards, version: number) => void;
}

export function resolveStationLimitsFilter(
  rawStationCode: string,
): WorkshopLimitsStationFilter | null {
  const code = String(rawStationCode || "").trim().toUpperCase();
  if (!code) return null;
  if (code === "CNC" || code === "DRILL" || code.includes("CNC")) return "CNC";
  if (code === "VACUUM" || code.includes("VACUUM")) return "VACUUM";
  if (code === "VENEER_PRESS" || code === "VENEER" || code.includes("VENEER")) {
    return "VENEER_PRESS";
  }
  if (code === "PAINT" || code.includes("PAINT")) return "PAINT";
  if (code === "SAW" || code.includes("SAW")) return "SAW";
  if (code === "EDGE" || code.includes("EDGE")) return "EDGE";
  if (code === "PLANER" || code === "MOLDER" || code === "MITER" || code === "TRIM") {
    return "MOLDER";
  }
  if (code === "SANDING" || code === "GLUE" || code === "ASSM") return "ENGINEERING";
  return null;
}

const STATION_FILTER_TITLES_FA: Record<WorkshopLimitsStationFilter, string> = {
  CNC: "محدودیت‌ها و دستگاه‌های ایستگاه CNC",
  VACUUM: "محدودیت‌ها و دستگاه‌های وکیوم / ممبران",
  VENEER_PRESS: "محدودیت‌ها و دستگاه‌های پرس روکش",
  PAINT: "کابین‌های رنگ و محدودیت‌ها",
  SAW: "محدودیت اره پنل‌بر و ورق‌های استاندارد",
  EDGE: "محدودیت دستگاه لبه‌چسبان (PVC)",
  MOLDER: "محدودیت رنده و مولدر",
  ENGINEERING: "محدودیت‌های مهندسی و DFM",
};

export function WorkshopLimitsSettingsPanel({
  stationFilter = null,
  compact = false,
  onSavedStandards,
}: WorkshopLimitsSettingsPanelProps = {}) {
  const [loading, setLoading] = React.useState(true);
  const [serverData, setServerData] = React.useState<WorkshopEngineeringSettingsResponse | null>(null);
  const [standards, setStandards] = React.useState<WorkshopStandards>(() => initialWorkshopStandards());
  const [savedSnapshot, setSavedSnapshot] = React.useState<string>(() =>
    JSON.stringify(initialWorkshopStandards()),
  );
  const [subTab, setSubTab] = React.useState<SubTabId>("machines");
  const [saving, setSaving] = React.useState(false);
  const [conflictError, setConflictError] = React.useState(false);

  // Station collapsible cards
  const [sawOpen, setSawOpen] = React.useState(true);
  const [edgeOpen, setEdgeOpen] = React.useState(true);
  const [molderOpen, setMolderOpen] = React.useState(stationFilter === "MOLDER");

  React.useEffect(() => {
    if (stationFilter === "MOLDER") {
      setMolderOpen(true);
    } else if (stationFilter === "SAW") {
      setSawOpen(true);
    } else if (stationFilter === "EDGE") {
      setEdgeOpen(true);
    }
  }, [stationFilter]);

  // Calibration modal
  const [calibrateOpen, setCalibrateOpen] = React.useState(false);
  const [calibrateStatus, setCalibrateStatus] = React.useState<"WORKSHOP_VERIFIED" | "MATERIAL_VERIFIED">(
    "WORKSHOP_VERIFIED",
  );
  const [caliperMm, setCaliperMm] = React.useState<number>(0);
  const [calibrateNote, setCalibrateNote] = React.useState("");
  const [calibrateBusy, setCalibrateBusy] = React.useState(false);

  // Confirm reset calibration modal
  const [confirmResetSaveOpen, setConfirmResetSaveOpen] = React.useState(false);

  // Version history modal
  const [historyOpen, setHistoryOpen] = React.useState(false);
  const [diffEntries, setDiffEntries] = React.useState<StandardsDiffEntry[] | null>(null);
  const [diffVersion, setDiffVersion] = React.useState<number | null>(null);

  // Material limit modal
  const [matDialogOpen, setMatDialogOpen] = React.useState(false);
  const [matEditingKey, setMatEditingKey] = React.useState<string | null>(null);
  const [matForm, setMatForm] = React.useState({
    id: "",
    minRadiusMm: 80,
    thicknessToleranceMm: 0.2,
    adhesiveMm: 0.1,
    veneerMm: 0.6,
    bendable: true,
    structuralGrade: "STRUCTURAL_MDF" as NonNullable<
      WorkshopStandards["materialLimits"][string]["structuralGrade"]
    >,
  });

  const loadFromServer = React.useCallback(async () => {
    setLoading(true);
    setConflictError(false);
    try {
      const { data } = await getWorkshopEngineeringSettings();
      setServerData(data);
      setStandards(data.standards);
      setSavedSnapshot(JSON.stringify(data.standards));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadFromServer();
  }, [loadFromServer]);

  const isDirty = React.useMemo(
    () => JSON.stringify(standards) !== savedSnapshot,
    [standards, savedSnapshot],
  );

  const calibrationStatus =
    serverData?.calibrationStatus ??
    (standards.isExperimental === false ? "WORKSHOP_VERIFIED" : "DEFAULT");

  const executeSave = async (overrideStandards?: WorkshopStandards) => {
    const targetStd = overrideStandards ?? standards;
    setSaving(true);
    setConflictError(false);
    try {
      const sanitized: WorkshopStandards = {
        ...targetStd,
        sawLimits: cleanOptionalRecord(targetStd.sawLimits),
        edgeBanderLimits: cleanOptionalRecord(targetStd.edgeBanderLimits),
      };
      const updated = await updateWorkshopEngineeringSettings(
        sanitized,
        serverData?.version ?? 0,
      );
      setServerData(updated);
      setStandards(updated.standards);
      setSavedSnapshot(JSON.stringify(updated.standards));
      setConfirmResetSaveOpen(false);
      onSavedStandards?.(updated.standards, updated.version);
      toast.success(`محدودیت‌های کارگاه در نسخه v${updated.version} ذخیره شد`);
    } catch (err) {
      if (isRevisionConflictError(err)) {
        setConflictError(true);
        toast.error("تنظیمات توسط کاربر دیگری تغییر کرده است. لطفاً بازخوانی کنید.");
      } else {
        toast.error("خطا در ذخیره تنظیمات محدودیت‌های کارگاه");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSaveClick = () => {
    if (calibrationStatus !== "DEFAULT") {
      setConfirmResetSaveOpen(true);
      return;
    }
    void executeSave();
  };

  const handleCalibrateConfirm = async () => {
    setCalibrateBusy(true);
    try {
      const updated = await calibrateWorkshopEngineeringSettings({
        target: "all",
        calibrationStatus: calibrateStatus,
        ...(caliperMm > 0 ? { caliperReadingMm: caliperMm } : {}),
        ...(calibrateNote.trim() ? { note: calibrateNote.trim() } : {}),
        ...(typeof serverData?.version === "number" && serverData.version > 0
          ? { version: serverData.version }
          : {}),
      });
      setServerData(updated);
      setStandards(updated.standards);
      setSavedSnapshot(JSON.stringify(updated.standards));
      setCalibrateOpen(false);
      onSavedStandards?.(updated.standards, updated.version);
      toast.success("کالیبراسیون کارگاه با موفقیت ثبت شد");
    } catch {
      toast.error("ثبت کالیبراسیون ناموفق بود");
    } finally {
      setCalibrateBusy(false);
    }
  };

  const updateSaw = (patch: Partial<SawLimits>) => {
    setStandards((prev) => ({
      ...prev,
      ...(patch.sawKerfMm !== undefined ? { sawKerfMm: patch.sawKerfMm } : {}),
      sawLimits: {
        ...(prev.sawLimits ?? {}),
        ...patch,
      },
    }));
  };

  const updateEdgeBander = (patch: Partial<EdgeBanderLimits>) => {
    setStandards((prev) => ({
      ...prev,
      edgeBanderLimits: {
        ...(prev.edgeBanderLimits ?? {}),
        ...patch,
      },
    }));
  };

  const updateMolder = (
    patch: Partial<NonNullable<WorkshopStandards["molderPlanerLimits"]>>,
  ) => {
    setStandards((prev) => ({
      ...prev,
      molderPlanerLimits: {
        minFeedLengthMm: prev.molderPlanerLimits?.minFeedLengthMm ?? 400,
        maxWidthMm: prev.molderPlanerLimits?.maxWidthMm ?? 220,
        maxThicknessMm: prev.molderPlanerLimits?.maxThicknessMm ?? 80,
        defaultStockStickLengthMm: prev.molderPlanerLimits?.defaultStockStickLengthMm ?? 3000,
        planerAllowanceThicknessMm: prev.molderPlanerLimits?.planerAllowanceThicknessMm ?? 3,
        planerAllowanceWidthMm: prev.molderPlanerLimits?.planerAllowanceWidthMm ?? 4,
        ...patch,
      },
    }));
  };

  const openMaterialDialog = (key?: string) => {
    if (key && standards.materialLimits[key]) {
      const m = standards.materialLimits[key]!;
      setMatEditingKey(key);
      setMatForm({
        id: key,
        minRadiusMm: m.minRadiusMm,
        thicknessToleranceMm: m.thicknessToleranceMm,
        adhesiveMm: m.adhesiveMm,
        veneerMm: m.veneerMm,
        bendable: m.bendable !== false,
        structuralGrade: m.structuralGrade ?? "STRUCTURAL_MDF",
      });
    } else {
      setMatEditingKey(null);
      setMatForm({
        id: "",
        minRadiusMm: 80,
        thicknessToleranceMm: 0.2,
        adhesiveMm: 0.1,
        veneerMm: 0.6,
        bendable: true,
        structuralGrade: "STRUCTURAL_MDF",
      });
    }
    setMatDialogOpen(true);
  };

  const saveMaterialLimit = (e: React.FormEvent) => {
    e.preventDefault();
    const key = (matEditingKey ?? matForm.id).trim().replace(/\s+/g, "_");
    if (!key) return;
    setStandards((prev) => ({
      ...prev,
      materialLimits: {
        ...prev.materialLimits,
        [key]: {
          ...prev.materialLimits[key],
          minRadiusMm: Math.max(1, matForm.minRadiusMm),
          thicknessToleranceMm: Math.max(0, matForm.thicknessToleranceMm),
          adhesiveMm: Math.max(0, matForm.adhesiveMm),
          veneerMm: Math.max(0, matForm.veneerMm),
          bendable: matForm.bendable,
          structuralGrade: matForm.structuralGrade,
        },
      },
    }));
    setMatDialogOpen(false);
  };

  if (loading && !serverData) {
    return (
      <Card className="p-6 text-center text-xs text-muted-foreground">
        در حال بارگذاری محدودیت‌های کارگاه و دستگاه‌ها...
      </Card>
    );
  }

  const isFiltered = Boolean(stationFilter);
  const showCnc = stationFilter === "CNC" || (!isFiltered && subTab === "machines");
  const showVacuum = stationFilter === "VACUUM" || (!isFiltered && subTab === "machines");
  const showVeneer = stationFilter === "VENEER_PRESS" || (!isFiltered && subTab === "machines");
  const showSheets = stationFilter === "SAW" || (!isFiltered && subTab === "machines");
  const showPaint = stationFilter === "PAINT" || (!isFiltered && subTab === "stations");
  const showSaw = stationFilter === "SAW" || (!isFiltered && subTab === "stations");
  const showEdge = stationFilter === "EDGE" || (!isFiltered && subTab === "stations");
  const showMolder = stationFilter === "MOLDER" || (!isFiltered && subTab === "stations");
  const showEngineering = stationFilter === "ENGINEERING" || (!isFiltered && subTab === "engineering");

  const headerTitle = stationFilter
    ? STATION_FILTER_TITLES_FA[stationFilter]
    : "محدودیت‌های کارگاه و دستگاه‌ها";

  return (
    <div className={cn(compact ? "space-y-3" : "space-y-4")} data-testid="workshop-limits-panel">
      {/* Compact Top Action Bar */}
      <Card
        className={cn(
          "flex flex-wrap items-center justify-between gap-2 border-border bg-card",
          compact ? "px-2.5 py-2" : "px-3 py-2.5",
        )}
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <Sliders className="size-4 text-primary" />
            <span className="text-sm font-semibold text-foreground">{headerTitle}</span>
          </div>
          <Badge variant="outline" className="font-mono text-[11px]">
            v{serverData?.version ?? 0}
          </Badge>
          <button
            type="button"
            data-testid="wl-calibration-btn"
            onClick={() => setCalibrateOpen(true)}
            className={cn(
              "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors",
              calibrationStatus === "MATERIAL_VERIFIED"
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : calibrationStatus === "WORKSHOP_VERIFIED"
                  ? "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                  : "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
            )}
          >
            <ShieldCheck className="size-3.5" />
            <span>
              {calibrationStatus === "MATERIAL_VERIFIED"
                ? "کالیبره با کولیس"
                : calibrationStatus === "WORKSHOP_VERIFIED"
                  ? "کالیبره کارگاهی"
                  : "کالیبره‌نشده"}
            </span>
          </button>
          {isDirty && (
            <Badge variant="secondary" className="bg-amber-500/15 text-[11px] text-amber-700 dark:text-amber-300">
              تغییرات ذخیره‌نشده
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {conflictError && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void loadFromServer()}
              className="h-8 gap-1 text-xs text-destructive"
            >
              <RefreshCw className="size-3.5" />
              <span>بارگذاری نسخه جدید</span>
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="wl-history-btn"
            onClick={() => setHistoryOpen(true)}
            className="h-8 gap-1 text-xs"
          >
            <History className="size-3.5" />
            <span>تاریخچه ({serverData?.versions?.length ?? 0})</span>
          </Button>
          {isDirty && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="wl-reset-btn"
              onClick={() => {
                if (serverData) {
                  setStandards(serverData.standards);
                  setSavedSnapshot(JSON.stringify(serverData.standards));
                }
              }}
              className="h-8 gap-1 text-xs"
            >
              <RotateCcw className="size-3.5" />
              <span>انصراف</span>
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            disabled={saving || !isDirty}
            data-testid="wl-save-btn"
            onClick={handleSaveClick}
            className="h-8 gap-1.5 text-xs"
          >
            <Save className="size-3.5" />
            <span>{saving ? "در حال ذخیره..." : "ذخیره تغییرات"}</span>
          </Button>
        </div>
      </Card>

      {/* Compact Sub-Navigation Pills */}
      {!isFiltered && (
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="بخش‌های محدودیت کارگاه">
          {(
            [
              {
                id: "machines",
                label: "دستگاه‌های میزکار و ورق",
                count:
                  Object.keys(standards.cncBedLimits ?? {}).length +
                  Object.keys(standards.vacuumBedLimits ?? {}).length +
                  Object.keys(standards.veneerPressLimits ?? {}).length +
                  Object.keys(standards.sheetLimits ?? {}).length,
              },
              {
                id: "stations",
                label: "سایر ایستگاه‌ها (اره · لبه · رنگ · رنده)",
                count: Object.keys(standards.paintBoothLimits ?? {}).length,
              },
              {
                id: "engineering",
                label: "محدودیت‌های مهندسی و خمش (DFM)",
                count: Object.keys(standards.materialLimits ?? {}).length,
              },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={subTab === item.id}
              data-testid={`wl-subtab-${item.id}`}
              onClick={() => setSubTab(item.id)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors",
                subTab === item.id
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-foreground hover:bg-muted/60",
              )}
            >
              <span>{item.label}</span>
              {item.count > 0 && (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.2 font-mono text-[10px]",
                    subTab === item.id ? "bg-primary-foreground/20" : "bg-muted text-muted-foreground",
                  )}
                >
                  {item.count}
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      {/* Unified Sections */}
      <div className="space-y-3">
        {showCnc && (
          <WorkshopMachineTable
            kind="cnc"
            title="دستگاه‌های CNC"
            subtitle="امکان تعریف چند دستگاه CNC؛ در صورت مناسب‌بودن حداقل یک دستگاه فعال، قطعه مجاز است."
            entries={standards.cncBedLimits as Record<string, MachineEntryRecord>}
            presets={CNC_PRESETS}
            testIdPrefix="wl-cnc"
            defaultAllowRotation
            onChange={(next) =>
              setStandards((prev) => ({
                ...prev,
                cncBedLimits: next as WorkshopStandards["cncBedLimits"],
              }))
            }
          />
        )}

        {showVacuum && (
          <WorkshopMachineTable
            kind="vacuum"
            title="دستگاه‌های وکیوم / ممبران"
            subtitle="ابعاد میز و اضافه‌سایز PVC برای چند دستگاه وکیوم با همان ساختار یکپارچه."
            entries={(standards.vacuumBedLimits ?? {}) as Record<string, MachineEntryRecord>}
            presets={VACUUM_PRESETS}
            testIdPrefix="wl-vacuum"
            defaultOversizeMm={standards.vacuumOversizePerSideMm ?? 5}
            defaultAllowRotation={standards.vacuumAllowRotation ?? false}
            onChange={(next) =>
              setStandards((prev) => ({
                ...prev,
                vacuumBedLimits: next as WorkshopStandards["vacuumBedLimits"],
              }))
            }
          />
        )}

        {showVeneer && (
          <WorkshopMachineTable
            kind="veneer"
            title="دستگاه‌های پرس روکش"
            subtitle="چند دستگاه پرس گرم/سرد روکش طبیعی و لمینت با کنترل اضافه‌سایز و ضخامت."
            entries={(standards.veneerPressLimits ?? {}) as Record<string, MachineEntryRecord>}
            presets={VENEER_PRESETS}
            testIdPrefix="wl-veneer"
            defaultOversizeMm={standards.pressOversizePerSideMm ?? 10}
            defaultAllowRotation
            onChange={(next) =>
              setStandards((prev) => ({
                ...prev,
                veneerPressLimits: next as Record<string, VeneerPressLimit>,
              }))
            }
          />
        )}

        {showPaint && (
          <WorkshopMachineTable
            kind="paint"
            title="کابین‌های رنگ و پلی‌اورتان"
            subtitle="ظرفیت ابعادی قطعات رنگی، پلی‌اورتان و پتینه در کارگاه رنگ."
            entries={(standards.paintBoothLimits ?? {}) as Record<string, MachineEntryRecord>}
            presets={PAINT_PRESETS}
            testIdPrefix="wl-paint"
            defaultAllowRotation
            onChange={(next) =>
              setStandards((prev) => ({
                ...prev,
                paintBoothLimits: next as Record<string, PaintBoothLimit>,
              }))
            }
          />
        )}

        {showSaw && (
          <Card className="overflow-hidden border-border bg-card" data-testid="wl-saw-card">
            <button
              type="button"
              onClick={() => setSawOpen((v) => !v)}
              className="flex w-full items-center justify-between border-b border-border/60 px-3 py-2.5 text-right"
            >
              <div className="flex items-center gap-2">
                {sawOpen ? (
                  <ChevronDown className="size-4 text-muted-foreground" />
                ) : (
                  <ChevronLeft className="size-4 text-muted-foreground" />
                )}
                <div>
                  <div className="text-sm font-semibold text-foreground">محدودیت اره پنل‌بر / کات</div>
                  <p className="text-[11px] text-muted-foreground">
                    حداکثر کورس برش، ضخامت تیغه (Kerf)، حاشیه دوربری و حداقل عرض نوار ایمن
                  </p>
                </div>
              </div>
            </button>
            {sawOpen && (
              <div className="grid grid-cols-2 gap-2.5 p-3 sm:grid-cols-3 lg:grid-cols-6 text-xs">
                <label className="space-y-1">
                  <span className="text-[11px] text-muted-foreground">حداکثر طول برش (mm)</span>
                  <NumericInput
                    data-testid="wl-saw-max-length"
                    value={standards.sawLimits?.maxCutLengthMm ?? 0}
                    min={0}
                    onChange={(v) => updateSaw({ maxCutLengthMm: v > 0 ? v : undefined })}
                    className="h-8 font-mono text-xs"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-muted-foreground">حداکثر عرض برش (mm)</span>
                  <NumericInput
                    data-testid="wl-saw-max-width"
                    value={standards.sawLimits?.maxCutWidthMm ?? 0}
                    min={0}
                    onChange={(v) => updateSaw({ maxCutWidthMm: v > 0 ? v : undefined })}
                    className="h-8 font-mono text-xs"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-muted-foreground">ضخامت تیغه Kerf (mm)</span>
                  <NumericInput
                    data-testid="wl-saw-kerf"
                    value={standards.sawLimits?.sawKerfMm ?? standards.sawKerfMm ?? 3.2}
                    min={0.5}
                    allowDecimal
                    onChange={(v) => updateSaw({ sawKerfMm: v })}
                    className="h-8 font-mono text-xs"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-muted-foreground">حاشیه دوربری ورق (mm)</span>
                  <NumericInput
                    data-testid="wl-saw-trim"
                    value={standards.sawLimits?.trimPerSideMm ?? 0}
                    min={0}
                    allowDecimal
                    onChange={(v) => updateSaw({ trimPerSideMm: v })}
                    className="h-8 font-mono text-xs"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-muted-foreground">حداقل عرض نوار (mm)</span>
                  <NumericInput
                    data-testid="wl-saw-min-strip"
                    value={standards.sawLimits?.minStripWidthMm ?? 0}
                    min={0}
                    onChange={(v) => updateSaw({ minStripWidthMm: v > 0 ? v : undefined })}
                    className="h-8 font-mono text-xs"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-muted-foreground">حداکثر ارتفاع کتاب‌برش (mm)</span>
                  <NumericInput
                    data-testid="wl-saw-max-stack"
                    value={standards.sawLimits?.maxStackThicknessMm ?? 0}
                    min={0}
                    onChange={(v) => updateSaw({ maxStackThicknessMm: v > 0 ? v : undefined })}
                    className="h-8 font-mono text-xs"
                  />
                </label>
              </div>
            )}
          </Card>
        )}

        {showSheets && (
          <WorkshopMachineTable
            kind="sheet"
            title="ورق‌های استاندارد کارگاه"
            subtitle="ابعاد ورق‌های خام مصرفی کارگاه برای چیدمان و کنترل ابعاد قطعات."
            entries={standards.sheetLimits as Record<string, MachineEntryRecord>}
            presets={SHEET_PRESETS}
            testIdPrefix="wl-sheet"
            defaultOpen={false}
            defaultOversizeMm={10}
            defaultAllowRotation
            onChange={(next) =>
              setStandards((prev) => ({
                ...prev,
                sheetLimits: next as WorkshopStandards["sheetLimits"],
              }))
            }
          />
        )}

        {showEdge && (
          <Card className="overflow-hidden border-border bg-card" data-testid="wl-edge-card">
            <button
              type="button"
              onClick={() => setEdgeOpen((v) => !v)}
              className="flex w-full items-center justify-between border-b border-border/60 px-3 py-2.5 text-right"
            >
              <div className="flex items-center gap-2">
                {edgeOpen ? (
                  <ChevronDown className="size-4 text-muted-foreground" />
                ) : (
                  <ChevronLeft className="size-4 text-muted-foreground" />
                )}
                <div>
                  <div className="text-sm font-semibold text-foreground">محدودیت دستگاه لبه‌چسبان (PVC)</div>
                  <p className="text-[11px] text-muted-foreground">
                    حداقل ابعاد قابل تغذیه روی زنجیر دستگاه، بازه ضخامت ورق و حداکثر ضخامت نوار لبه
                  </p>
                </div>
              </div>
            </button>
            {edgeOpen && (
              <div className="grid grid-cols-2 gap-2.5 p-3 sm:grid-cols-3 lg:grid-cols-6 text-xs">
                <label className="space-y-1">
                  <span className="text-[11px] text-muted-foreground">حداقل عرض قطعه (mm)</span>
                  <NumericInput
                    data-testid="wl-edge-min-width"
                    value={standards.edgeBanderLimits?.minWidthMm ?? 0}
                    min={0}
                    onChange={(v) => updateEdgeBander({ minWidthMm: v > 0 ? v : undefined })}
                    className="h-8 font-mono text-xs"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-muted-foreground">حداقل طول قطعه (mm)</span>
                  <NumericInput
                    data-testid="wl-edge-min-length"
                    value={standards.edgeBanderLimits?.minLengthMm ?? 0}
                    min={0}
                    onChange={(v) => updateEdgeBander({ minLengthMm: v > 0 ? v : undefined })}
                    className="h-8 font-mono text-xs"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-muted-foreground">حداقل ضخامت قطعه (mm)</span>
                  <NumericInput
                    data-testid="wl-edge-min-thickness"
                    value={standards.edgeBanderLimits?.minThicknessMm ?? 0}
                    min={0}
                    allowDecimal
                    onChange={(v) => updateEdgeBander({ minThicknessMm: v > 0 ? v : undefined })}
                    className="h-8 font-mono text-xs"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-muted-foreground">حداکثر ضخامت قطعه (mm)</span>
                  <NumericInput
                    data-testid="wl-edge-max-thickness"
                    value={standards.edgeBanderLimits?.maxThicknessMm ?? 0}
                    min={0}
                    allowDecimal
                    onChange={(v) => updateEdgeBander({ maxThicknessMm: v > 0 ? v : undefined })}
                    className="h-8 font-mono text-xs"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-muted-foreground">حداکثر ضخامت نوار (mm)</span>
                  <NumericInput
                    data-testid="wl-edge-max-tape"
                    value={standards.edgeBanderLimits?.maxTapeThicknessMm ?? 0}
                    min={0}
                    allowDecimal
                    onChange={(v) => updateEdgeBander({ maxTapeThicknessMm: v > 0 ? v : undefined })}
                    className="h-8 font-mono text-xs"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-muted-foreground">سرنوار اضافی هر طرف (mm)</span>
                  <NumericInput
                    data-testid="wl-edge-overhang"
                    value={standards.edgeBanderLimits?.overhangPerSideMm ?? 0}
                    min={0}
                    onChange={(v) => updateEdgeBander({ overhangPerSideMm: v })}
                    className="h-8 font-mono text-xs"
                  />
                </label>
              </div>
            )}
          </Card>
        )}

        {showMolder && (
          <Card className="overflow-hidden border-border bg-card" data-testid="wl-molder-card">
            <button
              type="button"
              onClick={() => setMolderOpen((v) => !v)}
              className="flex w-full items-center justify-between border-b border-border/60 px-3 py-2.5 text-right"
            >
              <div className="flex items-center gap-2">
                {molderOpen ? (
                  <ChevronDown className="size-4 text-muted-foreground" />
                ) : (
                  <ChevronLeft className="size-4 text-muted-foreground" />
                )}
                <div>
                  <div className="text-sm font-semibold text-foreground">
                    محدودیت رنده، گندگی و چهارطرفه‌تراش (مولدر)
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    حداقل طول تغذیه شاخه، حداکثر عرض و ضخامت دهانه، و حق رنده‌تراشی
                  </p>
                </div>
              </div>
            </button>
            {molderOpen && (
              <div className="grid grid-cols-2 gap-2.5 p-3 sm:grid-cols-3 lg:grid-cols-6 text-xs">
                <label className="space-y-1">
                  <span className="text-[11px] text-muted-foreground">حداقل طول تغذیه (mm)</span>
                  <NumericInput
                    data-testid="wl-molder-min-feed"
                    value={standards.molderPlanerLimits?.minFeedLengthMm ?? 400}
                    min={1}
                    onChange={(v) => updateMolder({ minFeedLengthMm: v })}
                    className="h-8 font-mono text-xs"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-muted-foreground">حداکثر عرض دهانه (mm)</span>
                  <NumericInput
                    data-testid="wl-molder-max-width"
                    value={standards.molderPlanerLimits?.maxWidthMm ?? 220}
                    min={1}
                    onChange={(v) => updateMolder({ maxWidthMm: v })}
                    className="h-8 font-mono text-xs"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-muted-foreground">حداکثر ضخامت (mm)</span>
                  <NumericInput
                    data-testid="wl-molder-max-thickness"
                    value={standards.molderPlanerLimits?.maxThicknessMm ?? 80}
                    min={1}
                    onChange={(v) => updateMolder({ maxThicknessMm: v })}
                    className="h-8 font-mono text-xs"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-muted-foreground">طول شاخه استاندارد (mm)</span>
                  <NumericInput
                    data-testid="wl-molder-stick-length"
                    value={standards.molderPlanerLimits?.defaultStockStickLengthMm ?? 3000}
                    min={1}
                    onChange={(v) => updateMolder({ defaultStockStickLengthMm: v })}
                    className="h-8 font-mono text-xs"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-muted-foreground">اضافه‌ضخامت رنده (mm)</span>
                  <NumericInput
                    value={standards.molderPlanerLimits?.planerAllowanceThicknessMm ?? 3}
                    min={0}
                    allowDecimal
                    onChange={(v) => updateMolder({ planerAllowanceThicknessMm: v })}
                    className="h-8 font-mono text-xs"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-muted-foreground">اضافه‌عرض رنده (mm)</span>
                  <NumericInput
                    value={standards.molderPlanerLimits?.planerAllowanceWidthMm ?? 4}
                    min={0}
                    allowDecimal
                    onChange={(v) => updateMolder({ planerAllowanceWidthMm: v })}
                    className="h-8 font-mono text-xs"
                  />
                </label>
              </div>
            )}
          </Card>
        )}

        {showEngineering && (
          <>
          <Card className="border-border bg-card p-3">
            <div className="mb-2.5 text-sm font-semibold text-foreground">
              تلرانس‌های ساخت، ماشین‌کاری و قوس (DFM)
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 text-xs">
              <label className="space-y-1">
                <span className="text-[11px] text-muted-foreground">حداقل گوشت باقی‌مانده (mm)</span>
                <NumericInput
                  data-testid="wl-eng-min-web"
                  value={standards.minRemainingWebMm ?? 4}
                  min={0}
                  allowDecimal
                  onChange={(v) => setStandards((p) => ({ ...p, minRemainingWebMm: v }))}
                  className="h-8 font-mono text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-muted-foreground">لقی شیار مونتاژ (mm)</span>
                <NumericInput
                  value={standards.slotClearanceMm}
                  min={0}
                  allowDecimal
                  onChange={(v) => setStandards((p) => ({ ...p, slotClearanceMm: v }))}
                  className="h-8 font-mono text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-muted-foreground">حداقل تکیه‌گاه لبه (mm)</span>
                <NumericInput
                  value={standards.minEdgeBearingMm ?? 18}
                  min={1}
                  allowDecimal
                  onChange={(v) => setStandards((p) => ({ ...p, minEdgeBearingMm: v }))}
                  className="h-8 font-mono text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-muted-foreground">پوسته باقی‌مانده کِرف (mm)</span>
                <NumericInput
                  value={standards.kerfRemainingSkinMm}
                  min={0.1}
                  max={15.9}
                  allowDecimal
                  onChange={(v) => setStandards((p) => ({ ...p, kerfRemainingSkinMm: v }))}
                  className="h-8 font-mono text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-muted-foreground">حداقل جابه‌جایی درز (mm)</span>
                <NumericInput
                  value={standards.seams.minStaggerMm}
                  min={0}
                  onChange={(v) =>
                    setStandards((p) => ({ ...p, seams: { ...p.seams, minStaggerMm: v } }))
                  }
                  className="h-8 font-mono text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-muted-foreground">اضافه‌برش پرس هر طرف (mm)</span>
                <NumericInput
                  value={standards.pressOversizePerSideMm}
                  min={0}
                  allowDecimal
                  onChange={(v) => setStandards((p) => ({ ...p, pressOversizePerSideMm: v }))}
                  className="h-8 font-mono text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-muted-foreground">اضافه‌برش CNC هر طرف (mm)</span>
                <NumericInput
                  value={standards.cncTrimOversizePerSideMm}
                  min={0}
                  allowDecimal
                  onChange={(v) => setStandards((p) => ({ ...p, cncTrimOversizePerSideMm: v }))}
                  className="h-8 font-mono text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-muted-foreground">فاصله استاندارد ریب/استاد (mm)</span>
                <NumericInput
                  value={standards.ribSpacingMm}
                  min={1}
                  onChange={(v) => setStandards((p) => ({ ...p, ribSpacingMm: v }))}
                  className="h-8 font-mono text-xs"
                />
              </label>
            </div>
          </Card>

          <Card className="overflow-hidden border-border bg-card">
            <div className="flex items-center justify-between border-b border-border/60 px-3 py-2.5">
              <div>
                <div className="text-sm font-semibold text-foreground">
                  محدودیت متریال و حداقل شعاع خمش
                </div>
                <p className="text-[11px] text-muted-foreground">
                  حداقل شعاع مجاز، تلرانس ضخامت ورق، ضخامت چسب و روکش برای هر کد متریال
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                data-testid="wl-mat-add-btn"
                onClick={() => openMaterialDialog()}
                className="h-7 gap-1 px-2.5 text-xs"
              >
                <Plus className="size-3.5" />
                <span>افزودن متریال</span>
              </Button>
            </div>
            <div className="overflow-x-auto p-2.5">
              <table className="w-full border-collapse text-right text-xs">
                <thead>
                  <tr className="border-b border-border/70 text-[11px] text-muted-foreground">
                    <th className="px-2 py-1.5 font-medium">کد متریال</th>
                    <th className="px-2 py-1.5 font-medium">حداقل شعاع (mm)</th>
                    <th className="px-2 py-1.5 font-medium">تلرانس ضخامت</th>
                    <th className="px-2 py-1.5 font-medium">چسب / روکش</th>
                    <th className="px-2 py-1.5 font-medium">خمش</th>
                    <th className="w-20 px-2 py-1.5 text-left font-medium">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {Object.entries(standards.materialLimits).map(([matKey, matVal]) => (
                    <tr key={matKey} className="hover:bg-muted/40">
                      <td dir="ltr" className="px-2 py-1.5 text-right font-mono font-medium">
                        {matKey}
                      </td>
                      <td className="px-2 py-1.5 font-mono">{matVal.minRadiusMm} mm</td>
                      <td className="px-2 py-1.5 font-mono">±{matVal.thicknessToleranceMm} mm</td>
                      <td className="px-2 py-1.5 font-mono text-muted-foreground">
                        {matVal.adhesiveMm} / {matVal.veneerMm} mm
                      </td>
                      <td className="px-2 py-1.5">
                        {matVal.bendable === false ? "غیرقابل خمش" : "مجاز"}
                      </td>
                      <td className="px-2 py-1.5">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => openMaterialDialog(matKey)}
                            className="size-7"
                          >
                            <Pencil className="size-3.5" />
                          </Button>
                          {matKey !== "default" && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() =>
                                setStandards((p) => {
                                  const next = { ...p.materialLimits };
                                  delete next[matKey];
                                  return { ...p, materialLimits: next };
                                })
                              }
                              className="size-7 text-destructive"
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          </>
        )}
      </div>

      {/* Material Limit Dialog */}
      <Dialog open={matDialogOpen} onOpenChange={setMatDialogOpen}>
        <DialogContent className="max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle>
              {matEditingKey ? `ویرایش محدودیت ${matEditingKey}` : "افزودن محدودیت متریال"}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={saveMaterialLimit} className="space-y-3 text-xs">
            <label className="block space-y-1">
              <span className="font-medium">کد متریال (انگلیسی)</span>
              <Input
                dir="ltr"
                value={matForm.id}
                disabled={Boolean(matEditingKey)}
                onChange={(e) => setMatForm((f) => ({ ...f, id: e.target.value }))}
                placeholder="mdf_bendable"
                className="h-8 font-mono text-xs"
              />
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="space-y-1">
                <span className="font-medium">حداقل شعاع خمش (mm)</span>
                <NumericInput
                  value={matForm.minRadiusMm}
                  min={1}
                  onChange={(v) => setMatForm((f) => ({ ...f, minRadiusMm: v }))}
                  className="h-8 font-mono text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">تلرانس ضخامت (mm)</span>
                <NumericInput
                  value={matForm.thicknessToleranceMm}
                  min={0}
                  allowDecimal
                  onChange={(v) => setMatForm((f) => ({ ...f, thicknessToleranceMm: v }))}
                  className="h-8 font-mono text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">ضخامت چسب (mm)</span>
                <NumericInput
                  value={matForm.adhesiveMm}
                  min={0}
                  allowDecimal
                  onChange={(v) => setMatForm((f) => ({ ...f, adhesiveMm: v }))}
                  className="h-8 font-mono text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">ضخامت روکش (mm)</span>
                <NumericInput
                  value={matForm.veneerMm}
                  min={0}
                  allowDecimal
                  onChange={(v) => setMatForm((f) => ({ ...f, veneerMm: v }))}
                  className="h-8 font-mono text-xs"
                />
              </label>
            </div>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={matForm.bendable}
                onChange={(e) => setMatForm((f) => ({ ...f, bendable: e.target.checked }))}
              />
              <span>قابلیت خم‌پذیری دارد</span>
            </label>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setMatDialogOpen(false)}>
                انصراف
              </Button>
              <Button type="submit" size="sm">
                ثبت
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Calibration Modal */}
      <Dialog open={calibrateOpen} onOpenChange={setCalibrateOpen}>
        <DialogContent className="max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle>کالیبراسیون استانداردهای کارگاه</DialogTitle>
            <DialogDescription>
              تأیید فیزیکی دستگاه‌ها و متریال‌ها پس از اندازه‌گیری واقعی در کارگاه
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <label className="block space-y-1">
              <span className="font-medium">سطح کالیبراسیون</span>
              <select
                value={calibrateStatus}
                onChange={(e) =>
                  setCalibrateStatus(e.target.value as "WORKSHOP_VERIFIED" | "MATERIAL_VERIFIED")
                }
                className="h-8 w-full rounded border border-input bg-background px-2 text-xs"
              >
                <option value="WORKSHOP_VERIFIED">تأیید کارگاهی (ابعاد میزها و ماشین‌آلات)</option>
                <option value="MATERIAL_VERIFIED">تأیید کامل با کولیس (همراه با ضخامت ورق)</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="font-medium">اندازه کولیس ضخامت ورق (اختیاری - mm)</span>
              <NumericInput
                value={caliperMm}
                min={0}
                allowDecimal
                onChange={setCaliperMm}
                className="h-8 font-mono text-xs"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-medium">یادداشت کالیبراسیون</span>
              <Input
                value={calibrateNote}
                onChange={(e) => setCalibrateNote(e.target.value)}
                placeholder="مثلاً کالیبره با میز CNC اصلی و کولیس دیجیتال"
                className="h-8 text-xs"
              />
            </label>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setCalibrateOpen(false)}>
              انصراف
            </Button>
            <Button type="button" size="sm" disabled={calibrateBusy} onClick={handleCalibrateConfirm}>
              {calibrateBusy ? "در حال ثبت..." : "تأیید کالیبراسیون"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Calibration Reset on Save */}
      <Dialog open={confirmResetSaveOpen} onOpenChange={setConfirmResetSaveOpen}>
        <DialogContent className="max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="size-4 text-amber-500" />
              <span>بازنشانی وضعیت کالیبراسیون</span>
            </DialogTitle>
            <DialogDescription>
              با ذخیرهٔ نسخهٔ جدید، وضعیت کالیبراسیون کارگاه به «کالیبره‌نشده» برمی‌گردد تا پس از بررسی مجدداً تأیید شود. ادامه می‌دهید؟
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setConfirmResetSaveOpen(false)}
            >
              انصراف
            </Button>
            <Button type="button" size="sm" disabled={saving} onClick={() => void executeSave()}>
              ذخیره نسخه جدید
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Version History Modal */}
      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent className="max-h-[85vh] max-w-xl overflow-y-auto" dir="rtl">
          <DialogHeader>
            <DialogTitle>تاریخچه نسخه‌های محدودیت کارگاه</DialogTitle>
            <DialogDescription>
              مقایسه تغییرات یا بازگردانی به نسخه‌های قبلی ذخیره‌شده روی سرور
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 text-xs">
            {(!serverData?.versions || serverData.versions.length === 0) ? (
              <p className="py-4 text-center text-muted-foreground">
                هنوز نسخه‌ای در تاریخچه ثبت نشده است.
              </p>
            ) : (
              serverData.versions.map((ver) => (
                <div
                  key={ver.version}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-2.5"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-semibold">v{ver.version}</span>
                      {ver.isActive && <Badge variant="secondary">فعال</Badge>}
                    </div>
                    {ver.calibrationNote && (
                      <div className="text-[11px] text-muted-foreground">{ver.calibrationNote}</div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {ver.standards && (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setDiffEntries(previewStandardsDiff(standards, ver.standards!));
                            setDiffVersion(ver.version);
                          }}
                          className="h-7 text-[11px]"
                        >
                          مقایسه
                        </Button>
                        {!ver.isActive && (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => {
                              setStandards(ver.standards!);
                              setHistoryOpen(false);
                              void executeSave(ver.standards!);
                            }}
                            className="h-7 text-[11px]"
                          >
                            بازگردانی
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              ))
            )}

            {diffEntries && diffVersion !== null && (
              <div className="space-y-1.5 rounded-md border border-border bg-muted/40 p-2.5">
                <div className="font-semibold">
                  اختلاف نسخه فعلی با v{diffVersion} ({diffEntries.length} مورد)
                </div>
                {diffEntries.length === 0 ? (
                  <div className="text-muted-foreground">تفاوتی وجود ندارد.</div>
                ) : (
                  <ul className="space-y-1">
                    {diffEntries.slice(0, 12).map((d) => (
                      <li key={d.path} className="text-[11px]">
                        <span className="font-medium">{formatDiffPathFa(d.path)}</span>{" "}
                        <span dir="ltr" className="font-mono text-muted-foreground">
                          ({d.path})
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
