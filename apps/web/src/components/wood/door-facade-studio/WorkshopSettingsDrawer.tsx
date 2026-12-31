"use client";

import { RoomCalibration } from "./RoomCalibration";
import * as React from "react";
import {
  type DefaultSectionJointKind,
  type ProjectSettingsV2,
  type SettingInheritanceSource,
  type StandardsDiffEntry,
  type WorkshopStandards,
  previewStandardsDiff,
  resolveSettingWithInheritance,
} from "@warehouse-os/wood-engine";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  GitCompare,
  History,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  calibrateWorkshopEngineeringSettings,
  getWorkshopEngineeringSettings,
  updateWorkshopEngineeringSettings,
  type WorkshopEngineeringSettingsResponse,
} from "@/lib/studio-free-entry-api";
import { useAuthStore } from "@/lib/auth-store";
import { cn } from "@/lib/utils";
import { WorkshopLimitsSettingsPanel } from "@/app/admin/settings/workshop-limits-panel";
import { CabinetCalcSettingsPanel } from "./CabinetCalcSettingsPanel";
import { MaterialBankPanel } from "./MaterialBankPanel";
import { MaterialPicker } from "./MaterialPicker";
import { deriveWorkshopVerificationStatus } from "./ProjectDefaultsBar";
import { StudioNumberInput } from "./StudioNumberInput";
import { useStudioStore } from "./studio-store";

export interface WorkshopSettingsDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTab?: "workshop" | "project" | "materials" | "cabinet_calc" | "machines_limits";
}

const JOINT_MODE_OPTIONS: readonly { value: DefaultSectionJointKind; labelFa: string }[] = [
  { value: "INSET", labelFa: "توکار (کسر از عضو)" },
  { value: "OVER_UNDER", labelFa: "روکش روی دیواره" },
  { value: "UNDER_OVER", labelFa: "دیواره روی عضو" },
  { value: "MITER", labelFa: "فارسی‌بر ۴۵ درجه" },
  { value: "GROOVE", labelFa: "شیار / کام‌وزبانه" },
  { value: "BUTT_NO_DEDUCT", labelFa: "لب‌به‌لب بدون کسر" },
  { value: "SPACED", labelFa: "با فاصله / رِوِل" },
  { value: "FREE", labelFa: "آزاد" },
];

const SOURCE_LABELS_FA: Record<SettingInheritanceSource, { labelFa: string; cls: string }> = {
  WORKSHOP: {
    labelFa: "کارگاه",
    cls: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  },
  PROJECT: {
    labelFa: "پروژه",
    cls: "border-sky-500/40 bg-sky-500/15 text-sky-300",
  },
  ASSEMBLY: {
    labelFa: "مجموعه",
    cls: "border-violet-500/40 bg-violet-500/15 text-violet-300",
  },
  PART: {
    labelFa: "قطعه",
    cls: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  },
  DEFAULT: {
    labelFa: "پیش‌فرض سیستم",
    cls: "border-slate-500/40 bg-slate-500/15 text-slate-300",
  },
};

function formatDiffPathFa(path: string): string {
  if (path.includes("sheetLimits")) return "محدودیت ابعاد ورق";
  if (path.includes("vacuumBedLimits")) return "محدودیت میز وکیوم";
  if (path.includes("veneerPressLimits")) return "محدودیت پرس روکش";
  if (path.includes("paintBoothLimits")) return "محدودیت کابین رنگ";
  if (path.includes("sawLimits")) return "محدودیت اره پنل‌بر";
  if (path.includes("edgeBanderLimits")) return "محدودیت لبه‌چسبان";
  if (path.includes("molderPlanerLimits")) return "محدودیت رنده و چهارطرفه‌تراش";
  if (path.includes("cncBedLimits")) return "محدودیت میز CNC";
  if (path.includes("materialLimits")) return "محدودیت متریال و خمش";
  if (path.includes("minStaggerMm")) return "حداقل جابه‌جایی درز";
  if (path.includes("minRemainingWebMm")) return "حداقل گوشت باقی‌مانده";
  if (path.includes("thicknessToleranceMm")) return "تلرانس ضخامت ورق";
  if (path.includes("coating")) return "اضافه‌سایز پرس روکش";
  if (path.includes("calibration")) return "وضعیت کالیبراسیون";
  return "استاندارد مهندسی";
}

export function WorkshopSettingsDrawer({
  open,
  onOpenChange,
  initialTab = "project",
}: WorkshopSettingsDrawerProps): React.JSX.Element {
  const [unitSettings,showUnits]=React.useState(false);
  const userRole = useAuthStore((s) => s.user?.role);
  const canCalibrate = userRole === "ADMIN" || userRole === "MANAGER";

  const draft = useStudioStore((s) => s.draft);
  const displayUnit = useStudioStore((s) => s.displayUnit);
  const updateWorkshopStandards = useStudioStore((s) => s.updateWorkshopStandards);
  const upgradeWorkshopStandards = useStudioStore((s) => s.upgradeWorkshopStandards);
  const updateProjectSettings = useStudioStore((s) => s.updateProjectSettings);

  const [tab, setTab] = React.useState<"workshop" | "project" | "materials" | "cabinet_calc" | "machines_limits">(initialTab);
  const [serverSettings, setServerSettings] =
    React.useState<WorkshopEngineeringSettingsResponse | null>(null);
  const [calibrateModalOpen, setCalibrateModalOpen] = React.useState(false);
  const [calibrateTarget, setCalibrateTarget] = React.useState<
    "sheetLimits" | "cncBedLimits" | "materialLimits" | "all"
  >("all");
  const [calibrateStatus, setCalibrateStatus] = React.useState<
    "WORKSHOP_VERIFIED" | "MATERIAL_VERIFIED"
  >("WORKSHOP_VERIFIED");
  const [caliperMm, setCaliperMm] = React.useState<number | undefined>(undefined);
  const [calibrateNote, setCalibrateNote] = React.useState("");
  const [calibrateError, setCalibrateError] = React.useState<string | null>(null);
  const [calibrateBusy, setCalibrateBusy] = React.useState(false);

  const [newSheetId, setNewSheetId] = React.useState("");
  const [newSheetW, setNewSheetW] = React.useState(3660);
  const [newSheetH, setNewSheetH] = React.useState(1830);

  const [newBedId, setNewBedId] = React.useState("");
  const [newBedW, setNewBedW] = React.useState(3000);
  const [newBedH, setNewBedH] = React.useState(2100);

  const [diffEntries, setDiffEntries] = React.useState<StandardsDiffEntry[] | null>(null);
  const [diffTargetMeta, setDiffTargetMeta] = React.useState<{
    standards: WorkshopStandards;
    version: number;
  } | null>(null);
  const [saveWorkshopMessage, setSaveWorkshopMessage] = React.useState<string | null>(null);
  const [versionBusy, setVersionBusy] = React.useState(false);
  const [pendingCalibrationResetAction, setPendingCalibrationResetAction] = React.useState<
    | { kind: "save" }
    | { kind: "restore"; targetStandards: WorkshopStandards; sourceVersion: number }
    | null
  >(null);

  React.useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void getWorkshopEngineeringSettings().then(({ data }) => {
      if (!cancelled) {
        setServerSettings(data);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const std = draft.workshopStandards ?? serverSettings?.standards;
  const verificationStatus = deriveWorkshopVerificationStatus(std);
  const isExperimental =
    std?.isExperimental === false
      ? false
      : verificationStatus === "DEFAULT";

  const sheetEntries = React.useMemo(() => Object.entries(std?.sheetLimits ?? {}), [std?.sheetLimits]);
  const cncBedEntries = React.useMemo(() => Object.entries(std?.cncBedLimits ?? {}), [std?.cncBedLimits]);
  const firstSheetKey = sheetEntries[0]?.[0] ?? "MDF_2440_1220";
  const stdWithVacuum = std as
    | (WorkshopStandards & {
        vacuumBedLimits?: Record<
          string,
          {
            widthMm: number;
            heightMm: number;
            oversizePerSideMm?: number;
            allowRotation?: boolean;
            verificationStatus?: "DEFAULT" | "WORKSHOP_VERIFIED" | "MATERIAL_VERIFIED";
          }
        >;
      })
    | undefined;
  const firstVacuumKey =
    stdWithVacuum?.vacuumBedLimits && Object.keys(stdWithVacuum.vacuumBedLimits).length > 0
      ? Object.keys(stdWithVacuum.vacuumBedLimits)[0]!
      : "vacuum_default";
  const firstVacuum = stdWithVacuum?.vacuumBedLimits?.[firstVacuumKey] ?? {
    widthMm: 1300,
    heightMm: 2500,
    oversizePerSideMm: std?.vacuumOversizePerSideMm ?? 5,
  };

  const ps: ProjectSettingsV2 = draft.projectSettings ?? {};
  const workshopThicknessFallback = draft.projectDefaults.thicknessMm ?? 18;

  const thicknessRows: Array<{
    key:
      | "leftWallThicknessMm"
      | "rightWallThicknessMm"
      | "backPanelThicknessMm"
      | "topPanelThicknessMm"
      | "bottomPanelThicknessMm";
    labelFa: string;
    fallback: number;
  }> = [
    { key: "leftWallThicknessMm", labelFa: "ضخامت دیواره چپ", fallback: workshopThicknessFallback },
    { key: "rightWallThicknessMm", labelFa: "ضخامت دیواره راست", fallback: workshopThicknessFallback },
    { key: "topPanelThicknessMm", labelFa: "ضخامت سقف", fallback: workshopThicknessFallback },
    { key: "bottomPanelThicknessMm", labelFa: "ضخامت کف", fallback: workshopThicknessFallback },
    { key: "backPanelThicknessMm", labelFa: "ضخامت پشت‌کار", fallback: 8 },
  ];

  const handlePreviewStandardsUpgrade = (
    targetStandards?: WorkshopStandards,
    targetVersion?: number,
  ) => {
    if (!std) return;
    const target = targetStandards ?? serverSettings?.standards ?? std;
    const ver = targetVersion ?? serverSettings?.version ?? 1;
    const diffs = previewStandardsDiff(std, target);
    setDiffEntries(diffs);
    setDiffTargetMeta({ standards: target, version: ver });
  };

  const handleApplyStandardsUpgrade = () => {
    const targetStandards = diffTargetMeta?.standards ?? serverSettings?.standards;
    const targetVersion = diffTargetMeta?.version ?? serverSettings?.version ?? 1;
    if (!targetStandards) return;
    upgradeWorkshopStandards(targetStandards);
    updateProjectSettings({ standardsVersion: targetVersion });
    setDiffEntries(null);
    setDiffTargetMeta(null);
  };

  const hasActiveServerCalibration =
    (serverSettings?.calibrationStatus && serverSettings.calibrationStatus !== "DEFAULT") ||
    verificationStatus !== "DEFAULT";

  const executeRestoreServerVersion = async (
    targetStandards: WorkshopStandards,
    sourceVersion: number,
  ) => {
    if (!canCalibrate) return;
    setVersionBusy(true);
    setSaveWorkshopMessage(null);
    setPendingCalibrationResetAction(null);
    try {
      const updated = await updateWorkshopEngineeringSettings(
        targetStandards,
        serverSettings?.version ?? 0,
      );
      setServerSettings(updated);
      setSaveWorkshopMessage(`نسخه v${sourceVersion} به‌عنوان نسخه فعال کارگاه در سرور ثبت شد (v${updated.version} — نیاز به کالیبراسیون مجدد).`);
    } catch {
      setSaveWorkshopMessage("بازگردانی نسخه روی سرور با خطا مواجه شد.");
    } finally {
      setVersionBusy(false);
    }
  };

  const handleRestoreServerVersion = async (
    targetStandards: WorkshopStandards,
    sourceVersion: number,
  ) => {
    if (!canCalibrate) return;
    if (hasActiveServerCalibration) {
      setPendingCalibrationResetAction({ kind: "restore", targetStandards, sourceVersion });
      return;
    }
    await executeRestoreServerVersion(targetStandards, sourceVersion);
  };

  const handleAddSheet = (customId?: string, width = newSheetW, height = newSheetH) => {
    const rawId = (customId ?? newSheetId).trim().replace(/\s+/g, "_");
    const safeId = rawId || `SHEET_${Math.round(width)}_${Math.round(height)}`;
    if (!(width > 0 && height > 0)) return;
    updateWorkshopStandards((prev) => ({
      ...prev,
      sheetLimits: {
        ...prev.sheetLimits,
        [safeId]: { widthMm: width, heightMm: height },
      },
    }));
    if (!customId) setNewSheetId("");
  };

  const handleAddCncBed = (customId?: string, width = newBedW, height = newBedH) => {
    const rawId = (customId ?? newBedId).trim().replace(/\s+/g, "_");
    const safeId = rawId || `CNC_${Math.round(width)}_${Math.round(height)}`;
    if (!(width > 0 && height > 0)) return;
    updateWorkshopStandards((prev) => ({
      ...prev,
      cncBedLimits: {
        ...prev.cncBedLimits,
        [safeId]: { widthMm: width, heightMm: height },
      },
    }));
    if (!customId) setNewBedId("");
  };

  const handleSubmitCalibration = async () => {
    if (!canCalibrate) return;
    setCalibrateBusy(true);
    setCalibrateError(null);
    try {
      const hasCaliper = typeof caliperMm === "number" && caliperMm > 0;
      const effectiveStatus =
        calibrateStatus === "MATERIAL_VERIFIED" || hasCaliper
          ? "MATERIAL_VERIFIED"
          : "WORKSHOP_VERIFIED";
      const updated = await calibrateWorkshopEngineeringSettings({
        target: calibrateTarget,
        calibrationStatus: effectiveStatus,
        ...(hasCaliper ? { caliperReadingMm: caliperMm } : {}),
        ...(calibrateNote.trim() ? { note: calibrateNote.trim() } : {}),
        ...(serverSettings?.version && serverSettings.version >= 1
          ? { version: serverSettings.version }
          : {}),
      });
      if (updated.standards) {
        upgradeWorkshopStandards(updated.standards);
      }
      const refreshed = await getWorkshopEngineeringSettings();
      if (refreshed.fromApi) {
        setServerSettings(refreshed.data);
      } else {
        setServerSettings((prev) => ({
          ...(prev ?? {}),
          ...updated,
        }));
      }
      setCalibrateModalOpen(false);
    } catch {
      setCalibrateError("ثبت کالیبراسیون روی سرور با خطا مواجه شد.");
    } finally {
      setCalibrateBusy(false);
    }
  };

  const executeSaveWorkshopToServer = async () => {
    if (!std) return;
    setSaveWorkshopMessage(null);
    setPendingCalibrationResetAction(null);
    try {
      const updated = await updateWorkshopEngineeringSettings(std, serverSettings?.version ?? 0);
      setServerSettings(updated);
      setSaveWorkshopMessage("تنظیمات کارگاه روی سرور ذخیره شد.");
    } catch {
      setSaveWorkshopMessage("ذخیره تنظیمات کارگاه روی سرور ناموفق بود (تغییرات فقط در این پروژه اعمال شد).");
    }
  };

  const handleSaveWorkshopToServer = async () => {
    if (!std) return;
    if (hasActiveServerCalibration) {
      setPendingCalibrationResetAction({ kind: "save" });
      return;
    }
    await executeSaveWorkshopToServer();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir="rtl"
        data-testid="workshop-settings-drawer"
        className="max-h-[90vh] max-w-3xl overflow-auto border-[#3a3d45] bg-[#24262b] text-[#f3f4f6]"
      >
        {unitSettings&&<div className="room-studio room-settings-root"><RoomCalibration draft={draft} close={()=>showUnits(false)}/></div>}
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-sm text-white">
            <Sliders className="size-4 text-[#2dd4bf]" />
            <span>تنظیمات مهندسی کارگاه و پروژه</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-[#9ca3af]">
            پیکربندی ابعاد ورق، دستگاه CNC، ۵ ضخامت مستقل بدنه، اتصالات پیش‌فرض و ارث‌بری
          </DialogDescription>
        </DialogHeader>

        <div role="tablist" className="flex flex-wrap items-center gap-2 border-b border-[#3a3d45] pb-2">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "project"}
            data-testid="settings-tab-project"
            onClick={() => setTab("project")}
            className={cn(
              "rounded border px-3 py-1 text-xs font-medium",
              tab === "project"
                ? "border-[#0f766e] bg-[#0f766e] text-white"
                : "border-[#454a54] bg-[#1c1e22] text-[#c4c9d4]",
            )}
          >
            تنظیمات پروژه (۵ ضخامت مستقل)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "cabinet_calc"}
            data-testid="settings-tab-cabinet-calc"
            onClick={() => setTab("cabinet_calc")}
            className={cn(
              "rounded border px-3 py-1 text-xs font-medium",
              tab === "cabinet_calc"
                ? "border-[#b45309] bg-[#b45309] text-white"
                : "border-[#454a54] bg-[#1c1e22] text-[#c4c9d4]",
            )}
          >
            تنظیمات محاسباتی کابینت
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "workshop"}
            data-testid="settings-tab-workshop"
            onClick={() => setTab("workshop")}
            className={cn(
              "rounded border px-3 py-1 text-xs font-medium",
              tab === "workshop"
                ? "border-[#0284c7] bg-[#0284c7] text-white"
                : "border-[#454a54] bg-[#1c1e22] text-[#c4c9d4]",
            )}
          >
            استانداردهای کارگاه و کالیبراسیون
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "machines_limits"}
            data-testid="settings-tab-machines-limits"
            onClick={() => setTab("machines_limits")}
            className={cn(
              "rounded border px-3 py-1 text-xs font-medium",
              tab === "machines_limits"
                ? "border-[#7c3aed] bg-[#7c3aed] text-white"
                : "border-[#454a54] bg-[#1c1e22] text-[#c4c9d4]",
            )}
          >
            دستگاه‌ها و محدودیت‌ها
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "materials"}
            data-testid="settings-tab-materials"
            onClick={() => setTab("materials")}
            className={cn(
              "rounded border px-3 py-1 text-xs font-medium",
              tab === "materials"
                ? "border-[#0f766e] bg-[#0f766e] text-white"
                : "border-[#454a54] bg-[#1c1e22] text-[#c4c9d4]",
            )}
          >
            بانک متریال و اتصال انبار
          </button>
        </div>

        <div className="flex items-center gap-3 text-xs"><button type="button" data-testid="engineering-room-settings" className="border border-slate-500 rounded px-3 py-2" onClick={()=>showUnits(true)}>کالیبراسیون یونیت‌ها</button>
        {draft.workshopStandards?.roomCalibration&&<span>در یونیت‌ها، مقادیر کالیبراسیون پروژه اولویت دارند.</span>}</div>
        {tab === "machines_limits" ? (
          <div className="dark rounded-lg bg-background p-3 text-foreground" data-testid="studio-machines-limits-tab">
            <WorkshopLimitsSettingsPanel
              compact
              onSavedStandards={(nextStandards, nextVersion) => {
                upgradeWorkshopStandards(nextStandards);
                updateProjectSettings({ standardsVersion: nextVersion });
                void getWorkshopEngineeringSettings().then(({ data }) => {
                  setServerSettings(data);
                });
              }}
            />
          </div>
        ) : tab === "materials" ? (
          <MaterialBankPanel canManage={canCalibrate} />
        ) : tab === "cabinet_calc" ? (
          <CabinetCalcSettingsPanel
            workshopStandards={std}
            projectCabinetCalc={ps.cabinetCalc}
            canSaveWorkshop={canCalibrate}
            serverVersion={serverSettings?.version ?? 0}
            onUpdateWorkshopStandards={updateWorkshopStandards}
            onUpdateProjectCabinetCalc={(next) =>
              updateProjectSettings({ cabinetCalc: next })
            }
            onServerSaved={() => {
              void getWorkshopEngineeringSettings().then(({ data }) => {
                setServerSettings(data);
              });
            }}
          />
        ) : tab === "project" ? (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold text-white">۵ ضخامت مستقل اجزای سازه</h3>
              <button
                type="button"
                data-testid="project-reset-inheritance-btn"
                onClick={() =>
                  updateProjectSettings({
                    leftWallThicknessMm: undefined,
                    rightWallThicknessMm: undefined,
                    backPanelThicknessMm: undefined,
                    topPanelThicknessMm: undefined,
                    bottomPanelThicknessMm: undefined,
                    selectedSheetId: undefined,
                    selectedCncToolId: undefined,
                    defaultJoints: undefined,
                    defaultGaps: undefined,
                    concealedParts: undefined,
                  })
                }
                className="inline-flex items-center gap-1 rounded border border-[#454a54] bg-[#1c1e22] px-2.5 py-1 text-[11px] text-[#e5e7eb] hover:border-[#38bdf8]"
              >
                <RotateCcw className="size-3" />
                <span>بازگشت به ارث‌بری</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {thicknessRows.map((item) => {
                const resolved = resolveSettingWithInheritance({
                  projectValue: ps[item.key],
                  workshopValue: item.fallback,
                  fallbackValue: item.fallback,
                });
                const badge = SOURCE_LABELS_FA[resolved.source];
                return (
                  <div
                    key={item.key}
                    className="space-y-1 rounded border border-[#3a3d45] bg-[#1c1e22] p-2.5"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] text-[#e5e7eb]">{item.labelFa}</span>
                      <span
                        data-testid={`provenance-badge-${item.key}`}
                        className={cn("rounded border px-1.5 py-0.5 text-[9.5px]", badge.cls)}
                      >
                        {badge.labelFa}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <StudioNumberInput
                        variant="raw"
                        displayUnit={displayUnit}
                        minExclusive={0}
                        data-testid={`project-setting-${item.key}`}
                        value={resolved.value}
                        onCommit={(mm) => updateProjectSettings({ [item.key]: mm })}
                        className="h-7 flex-1 rounded border border-[#454a54] bg-[#24262b] px-2 font-mono text-xs text-white"
                      />
                      {ps[item.key] !== undefined && (
                        <button
                          type="button"
                          onClick={() => updateProjectSettings({ [item.key]: undefined })}
                          title="بازگشت به ارث‌بری"
                          className="rounded border border-[#454a54] px-1.5 py-1 text-[10px] text-[#9ca3af] hover:text-white"
                        >
                          ارث‌بری
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {(() => {
                const resolvedSheet = resolveSettingWithInheritance({
                  projectValue: ps.selectedSheetId,
                  workshopValue: firstSheetKey,
                  fallbackValue: firstSheetKey,
                });
                const sheetBadge = SOURCE_LABELS_FA[resolvedSheet.source];
                const sheetKeys = Array.from(
                  new Set([
                    ...Object.keys(std?.sheetLimits ?? {}),
                    "MDF_2440_1220",
                    "MDF_3660_1830",
                  ]),
                );
                return (
                  <div className="space-y-1 rounded border border-[#3a3d45] bg-[#1c1e22] p-2.5">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] text-[#e5e7eb]">ورق مرجع پروژه</span>
                      <span
                        data-testid="provenance-badge-selectedSheetId"
                        className={cn("rounded border px-1.5 py-0.5 text-[9.5px]", sheetBadge.cls)}
                      >
                        {sheetBadge.labelFa}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <select
                        aria-label="ورق مرجع پروژه"
                        data-testid="project-setting-selectedSheetId"
                        value={ps.selectedSheetId ?? ""}
                        onChange={(e) =>
                          updateProjectSettings({
                            selectedSheetId: e.target.value ? e.target.value : undefined,
                          })
                        }
                        className="h-7 flex-1 rounded border border-[#454a54] bg-[#24262b] px-2 text-xs text-white"
                      >
                        <option value="">ارث‌بری از کارگاه ({firstSheetKey})</option>
                        {sheetKeys.map((sk) => (
                          <option key={sk} value={sk}>
                            {sk}
                          </option>
                        ))}
                      </select>
                      {ps.selectedSheetId !== undefined && (
                        <button
                          type="button"
                          onClick={() => updateProjectSettings({ selectedSheetId: undefined })}
                          className="rounded border border-[#454a54] px-1.5 py-1 text-[10px] text-[#9ca3af] hover:text-white"
                        >
                          ارث‌بری
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}

              {(() => {
                const defaultTool = "TOOL_CNC_6MM";
                const resolvedTool = resolveSettingWithInheritance({
                  projectValue: ps.selectedCncToolId,
                  workshopValue: defaultTool,
                  fallbackValue: defaultTool,
                });
                const toolBadge = SOURCE_LABELS_FA[resolvedTool.source];
                return (
                  <div className="space-y-1 rounded border border-[#3a3d45] bg-[#1c1e22] p-2.5">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] text-[#e5e7eb]">ابزار / تیغه CNC پروژه</span>
                      <span
                        data-testid="provenance-badge-selectedCncToolId"
                        className={cn("rounded border px-1.5 py-0.5 text-[9.5px]", toolBadge.cls)}
                      >
                        {toolBadge.labelFa}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <select
                        aria-label="ابزار CNC پروژه"
                        data-testid="project-setting-selectedCncToolId"
                        value={ps.selectedCncToolId ?? ""}
                        onChange={(e) =>
                          updateProjectSettings({
                            selectedCncToolId: e.target.value ? e.target.value : undefined,
                          })
                        }
                        className="h-7 flex-1 rounded border border-[#454a54] bg-[#24262b] px-2 text-xs text-white"
                      >
                        <option value="">ارث‌بری از کارگاه (تیغه استاندارد ۶ میل)</option>
                        <option value="TOOL_CNC_3MM">تیغه ۳ میلی‌متر</option>
                        <option value="TOOL_CNC_6MM">تیغه ۶ میلی‌متر</option>
                        <option value="TOOL_CNC_8MM">تیغه ۸ میلی‌متر</option>
                        <option value="TOOL_CNC_12MM">تیغه ۱۲ میلی‌متر</option>
                      </select>
                      {ps.selectedCncToolId !== undefined && (
                        <button
                          type="button"
                          onClick={() => updateProjectSettings({ selectedCncToolId: undefined })}
                          className="rounded border border-[#454a54] px-1.5 py-1 text-[10px] text-[#9ca3af] hover:text-white"
                        >
                          ارث‌بری
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="space-y-2 rounded border border-[#3a3d45] bg-[#1c1e22] p-3">
              <h4 className="font-semibold text-white">اتصالات پیش‌فرض بخش‌ها</h4>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {(
                  [
                    ["topToSide", "اتصال سقف به دیواره"],
                    ["bottomToSide", "اتصال کف به دیواره"],
                    ["backToCarcass", "اتصال پشت‌کار به بدنه"],
                    ["shelfToSide", "اتصال طبقه به دیواره"],
                  ] as const
                ).map(([fieldKey, labelFa]) => (
                  <label key={fieldKey} className="space-y-1">
                    <span className="text-[11px] text-[#c4c9d4]">{labelFa}</span>
                    <select
                      data-testid={`project-joint-${fieldKey}`}
                      value={ps.defaultJoints?.[fieldKey] ?? "INSET"}
                      onChange={(e) =>
                        updateProjectSettings({
                          defaultJoints: {
                            ...(ps.defaultJoints ?? {}),
                            [fieldKey]: e.target.value as DefaultSectionJointKind,
                          },
                        })
                      }
                      className="h-8 w-full rounded border border-[#454a54] bg-[#24262b] px-2 text-xs text-white"
                    >
                      {JOINT_MODE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.labelFa}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-2 rounded border border-[#3a3d45] bg-[#1c1e22] p-3">
                <h4 className="font-semibold text-white">تنظیمات قطعات مخفی / زیرساخت</h4>
                <MaterialPicker
                  data-testid="concealed-material-picker"
                  label="متریال قطعات مخفی"
                  valueMaterialId={ps.concealedParts?.materialId}
                  valueMaterialType={ps.concealedParts?.materialType}
                  requiredThicknessMm={ps.concealedParts?.thicknessMm}
                  onChange={(mat) =>
                    updateProjectSettings({
                      concealedParts: {
                        ...(ps.concealedParts ?? {}),
                        materialId: mat.id,
                        materialType: mat.nameFa,
                        thicknessMm: mat.nominalThicknessMm,
                      },
                    })
                  }
                />
              </div>

              <div className="space-y-2 rounded border border-[#3a3d45] bg-[#1c1e22] p-3">
                <h4 className="font-semibold text-white">فواصل و لقی پیش‌فرض (میلی‌متر)</h4>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ["doorOuterGapMm", "درز بیرونی درب", 2],
                      ["doorCenterGapMm", "درز میانی دو درب", 2],
                      ["drawerGapMm", "درز بین کشوها", 3],
                      ["shelfClearanceMm", "لقی طرفین طبقه", 0],
                    ] as const
                  ).map(([gapKey, labelFa, defVal]) => (
                    <label key={gapKey} className="space-y-1">
                      <span className="text-[10.5px] text-[#c4c9d4]">{labelFa}</span>
                      <StudioNumberInput
                        variant="raw"
                        min={0}
                        value={ps.defaultGaps?.[gapKey] ?? defVal}
                        onCommit={(mm) =>
                          updateProjectSettings({
                            defaultGaps: { ...(ps.defaultGaps ?? {}), [gapKey]: mm },
                          })
                        }
                        className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-2 font-mono text-xs text-white"
                      />
                    </label>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4 text-xs">
            {isExperimental && (
              <div
                data-testid="workshop-experimental-banner"
                className="flex items-center gap-2 rounded border border-amber-500/40 bg-amber-950/40 px-3 py-2 text-amber-200"
              >
                <AlertTriangle className="size-4 shrink-0 text-amber-400" />
                <span>
                  مقادیر استاندارد کارگاهی روی حالت آزمایشی و کالیبره‌نشده قرار دارند. تا پیش از کالیبراسیون مدیر، محاسبات ممکن است با کارگاه اختلاف تلرانس داشته باشند.
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#3a3d45] bg-[#1c1e22] p-3">
              <div className="space-y-0.5">
                <div className="font-semibold text-white">وضعیت کالیبراسیون کارگاه</div>
                <div className="text-[11px] text-[#9ca3af]">
                  نسخه استاندارد سرور: {serverSettings?.version ?? 1}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href="/admin/settings?tab=workshop-limits"
                  className="inline-flex items-center gap-1 rounded border border-[#454a54] bg-[#24262b] px-2.5 py-1 text-[11px] text-[#7dd3fc] hover:border-[#38bdf8]"
                >
                  <ExternalLink className="size-3.5" />
                  <span>مدیریت کامل دستگاه‌ها در تنظیمات</span>
                </Link>
                <button
                  type="button"
                  data-testid="workshop-calibration-badge"
                onClick={() => {
                  setCalibrateError(null);
                  setCalibrateModalOpen(true);
                }}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded border px-3 py-1 text-xs font-semibold",
                  verificationStatus === "MATERIAL_VERIFIED"
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                    : verificationStatus === "WORKSHOP_VERIFIED"
                      ? "border-sky-500/40 bg-sky-500/15 text-sky-300"
                      : "border-amber-500/40 bg-amber-500/15 text-amber-300",
                )}
              >
                <ShieldCheck className="size-4" />
                  <span>
                    {verificationStatus === "MATERIAL_VERIFIED"
                      ? "کالیبره کامل با کولیس"
                      : verificationStatus === "WORKSHOP_VERIFIED"
                        ? "کالیبره کارگاهی تأییدشده"
                        : "کالیبره‌نشده (ثبت کالیبراسیون)"}
                  </span>
                </button>
              </div>
            </div>

            {std && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {/* Multiple Standard Sheets Card */}
                <div
                  data-testid="workshop-sheets-card"
                  className="space-y-2 rounded border border-[#3a3d45] bg-[#1c1e22] p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-semibold text-white">ورق‌های استاندارد کارگاه ({sheetEntries.length})</span>
                    <div className="flex flex-wrap gap-1">
                      {(
                        [
                          ["MDF_3660_1830", 3660, 1830],
                          ["MDF_2440_1220", 2440, 1220],
                        ] as const
                      ).map(([presetKey, w, h]) =>
                        std.sheetLimits[presetKey] ? null : (
                          <button
                            key={presetKey}
                            type="button"
                            data-testid={`workshop-sheet-quick-add-${presetKey}`}
                            onClick={() => handleAddSheet(presetKey, w, h)}
                            className="rounded border border-[#454a54] bg-[#24262b] px-1.5 py-0.5 font-mono text-[10px] text-[#7dd3fc] hover:border-[#38bdf8]"
                          >
                            + {w}×{h}
                          </button>
                        ),
                      )}
                    </div>
                  </div>

                  {sheetEntries.length === 0 ? (
                    <p className="text-[10.5px] text-[#9ca3af]">
                      هنوز ورقی در تنظیمات کارگاه ثبت نشده است. از دکمه‌های بالا یا فرم زیر ورق اضافه کنید.
                    </p>
                  ) : (
                    <div className="max-h-40 space-y-1.5 overflow-y-auto">
                      {sheetEntries.map(([sheetKey, sheetVal]) => (
                        <div
                          key={sheetKey}
                          data-testid={`workshop-sheet-row-${sheetKey}`}
                          className="space-y-1 rounded border border-[#3a3d45] bg-[#24262b]/70 p-2"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span dir="ltr" className="truncate font-mono text-[10.5px] font-semibold text-[#e5e7eb]">
                              {sheetKey}
                            </span>
                            <div className="flex items-center gap-1">
                              {sheetVal.verificationStatus && sheetVal.verificationStatus !== "DEFAULT" && (
                                <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1 py-0.2 text-[9px] text-emerald-300">
                                  تأییدشده
                                </span>
                              )}
                              <button
                                type="button"
                                aria-label={`حذف ورق ${sheetKey}`}
                                data-testid={`workshop-sheet-delete-${sheetKey}`}
                                onClick={() =>
                                  updateWorkshopStandards((prev) => {
                                    const next = { ...prev.sheetLimits };
                                    delete next[sheetKey];
                                    return { ...prev, sheetLimits: next };
                                  })
                                }
                                className="rounded p-0.5 text-rose-400 hover:bg-rose-500/15"
                              >
                                <Trash2 className="size-3" />
                              </button>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <label className="space-y-0.5">
                              <span className="text-[10px] text-[#c4c9d4]">طول (mm)</span>
                              <StudioNumberInput
                                variant="raw"
                                minExclusive={0}
                                aria-label={`طول ورق ${sheetKey}`}
                                data-testid={`workshop-sheet-width-${sheetKey}`}
                                value={sheetVal.widthMm}
                                onCommit={(mm) =>
                                  updateWorkshopStandards((prev) => ({
                                    ...prev,
                                    sheetLimits: {
                                      ...prev.sheetLimits,
                                      [sheetKey]: { ...sheetVal, widthMm: mm },
                                    },
                                  }))
                                }
                                className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1.5 font-mono text-[11px] text-white"
                              />
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-[10px] text-[#c4c9d4]">عرض (mm)</span>
                              <StudioNumberInput
                                variant="raw"
                                minExclusive={0}
                                aria-label={`عرض ورق ${sheetKey}`}
                                data-testid={`workshop-sheet-height-${sheetKey}`}
                                value={sheetVal.heightMm}
                                onCommit={(mm) =>
                                  updateWorkshopStandards((prev) => ({
                                    ...prev,
                                    sheetLimits: {
                                      ...prev.sheetLimits,
                                      [sheetKey]: { ...sheetVal, heightMm: mm },
                                    },
                                  }))
                                }
                                className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1.5 font-mono text-[11px] text-white"
                              />
                            </label>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-[1fr_72px_72px_auto] items-end gap-1 border-t border-[#3a3d45] pt-2">
                    <label className="space-y-0.5">
                      <span className="text-[9.5px] text-[#9ca3af]">کد ورق</span>
                      <input
                        type="text"
                        dir="ltr"
                        data-testid="workshop-sheet-add-id"
                        value={newSheetId}
                        onChange={(e) => setNewSheetId(e.target.value)}
                        placeholder="MDF_2800_2070"
                        className="h-6 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 font-mono text-[10.5px] text-white"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[9.5px] text-[#9ca3af]">طول</span>
                      <StudioNumberInput
                        variant="raw"
                        minExclusive={0}
                        data-testid="workshop-sheet-add-width"
                        value={newSheetW}
                        onCommit={setNewSheetW}
                        className="h-6 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 font-mono text-[10.5px] text-white"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[9.5px] text-[#9ca3af]">عرض</span>
                      <StudioNumberInput
                        variant="raw"
                        minExclusive={0}
                        data-testid="workshop-sheet-add-height"
                        value={newSheetH}
                        onCommit={setNewSheetH}
                        className="h-6 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 font-mono text-[10.5px] text-white"
                      />
                    </label>
                    <button
                      type="button"
                      data-testid="workshop-sheet-add-btn"
                      onClick={() => handleAddSheet()}
                      className="inline-flex h-6 items-center gap-0.5 rounded border border-[#38bdf8]/50 bg-[#0284c7]/25 px-2 text-[10px] font-medium text-[#7dd3fc] hover:bg-[#0284c7]/40"
                    >
                      <Plus className="size-3" />
                      <span>افزودن</span>
                    </button>
                  </div>
                </div>

                {/* CNC Bed Card (always visible even when cncBedLimits is empty) */}
                <div
                  data-testid="workshop-cnc-beds-card"
                  className="space-y-2 rounded border border-[#3a3d45] bg-[#1c1e22] p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-semibold text-white">محدودیت میز CNC ({cncBedEntries.length})</span>
                    {!std.cncBedLimits.cnc_main && !std.cncBedLimits.MAIN_CNC && (
                      <button
                        type="button"
                        data-testid="workshop-cnc-bed-quick-add"
                        onClick={() => handleAddCncBed("cnc_main", 3000, 2100)}
                        className="rounded border border-[#454a54] bg-[#24262b] px-1.5 py-0.5 text-[10px] text-[#7dd3fc] hover:border-[#38bdf8]"
                      >
                        + میز استاندارد ۳۰۰۰×۲۱۰۰
                      </button>
                    )}
                  </div>

                  {cncBedEntries.length === 0 ? (
                    <p
                      data-testid="workshop-cnc-beds-empty"
                      className="rounded border border-dashed border-[#454a54] px-2 py-2 text-[10.5px] text-[#9ca3af]"
                    >
                      هنوز میز CNC تعریف نشده است. برای بررسی محدودیت برش CNC روی قطعات، یک میز اضافه کنید.
                    </p>
                  ) : (
                    <div className="max-h-40 space-y-1.5 overflow-y-auto">
                      {cncBedEntries.map(([bedKey, bedVal]) => (
                        <div
                          key={bedKey}
                          data-testid={`workshop-cnc-bed-row-${bedKey}`}
                          className="space-y-1 rounded border border-[#3a3d45] bg-[#24262b]/70 p-2"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span dir="ltr" className="truncate font-mono text-[10.5px] font-semibold text-[#e5e7eb]">
                              {bedKey}
                            </span>
                            <div className="flex items-center gap-1">
                              {bedVal.verificationStatus && bedVal.verificationStatus !== "DEFAULT" && (
                                <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1 py-0.2 text-[9px] text-emerald-300">
                                  تأییدشده
                                </span>
                              )}
                              <button
                                type="button"
                                aria-label={`حذف میز ${bedKey}`}
                                data-testid={`workshop-cnc-bed-delete-${bedKey}`}
                                onClick={() =>
                                  updateWorkshopStandards((prev) => {
                                    const next = { ...prev.cncBedLimits };
                                    delete next[bedKey];
                                    return { ...prev, cncBedLimits: next };
                                  })
                                }
                                className="rounded p-0.5 text-rose-400 hover:bg-rose-500/15"
                              >
                                <Trash2 className="size-3" />
                              </button>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <label className="space-y-0.5">
                              <span className="text-[10px] text-[#c4c9d4]">حداکثر طول میز (mm)</span>
                              <StudioNumberInput
                                variant="raw"
                                minExclusive={0}
                                aria-label={`طول میز ${bedKey}`}
                                data-testid={`workshop-cnc-bed-width-${bedKey}`}
                                value={bedVal.widthMm}
                                onCommit={(mm) =>
                                  updateWorkshopStandards((prev) => ({
                                    ...prev,
                                    cncBedLimits: {
                                      ...prev.cncBedLimits,
                                      [bedKey]: { ...bedVal, widthMm: mm },
                                    },
                                  }))
                                }
                                className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1.5 font-mono text-[11px] text-white"
                              />
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-[10px] text-[#c4c9d4]">حداکثر عرض میز (mm)</span>
                              <StudioNumberInput
                                variant="raw"
                                minExclusive={0}
                                aria-label={`عرض میز ${bedKey}`}
                                data-testid={`workshop-cnc-bed-height-${bedKey}`}
                                value={bedVal.heightMm}
                                onCommit={(mm) =>
                                  updateWorkshopStandards((prev) => ({
                                    ...prev,
                                    cncBedLimits: {
                                      ...prev.cncBedLimits,
                                      [bedKey]: { ...bedVal, heightMm: mm },
                                    },
                                  }))
                                }
                                className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1.5 font-mono text-[11px] text-white"
                              />
                            </label>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-[1fr_72px_72px_auto] items-end gap-1 border-t border-[#3a3d45] pt-2">
                    <label className="space-y-0.5">
                      <span className="text-[9.5px] text-[#9ca3af]">کد میز CNC</span>
                      <input
                        type="text"
                        dir="ltr"
                        data-testid="workshop-cnc-bed-add-id"
                        value={newBedId}
                        onChange={(e) => setNewBedId(e.target.value)}
                        placeholder="cnc_router_2"
                        className="h-6 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 font-mono text-[10.5px] text-white"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[9.5px] text-[#9ca3af]">طول</span>
                      <StudioNumberInput
                        variant="raw"
                        minExclusive={0}
                        data-testid="workshop-cnc-bed-add-width"
                        value={newBedW}
                        onCommit={setNewBedW}
                        className="h-6 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 font-mono text-[10.5px] text-white"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[9.5px] text-[#9ca3af]">عرض</span>
                      <StudioNumberInput
                        variant="raw"
                        minExclusive={0}
                        data-testid="workshop-cnc-bed-add-height"
                        value={newBedH}
                        onCommit={setNewBedH}
                        className="h-6 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 font-mono text-[10.5px] text-white"
                      />
                    </label>
                    <button
                      type="button"
                      data-testid="workshop-cnc-bed-add-btn"
                      onClick={() => handleAddCncBed()}
                      className="inline-flex h-6 items-center gap-0.5 rounded border border-[#38bdf8]/50 bg-[#0284c7]/25 px-2 text-[10px] font-medium text-[#7dd3fc] hover:bg-[#0284c7]/40"
                    >
                      <Plus className="size-3" />
                      <span>افزودن</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {std && (
              <div
                data-testid="workshop-vacuum-bed-limits"
                className="space-y-2 rounded border border-[#3a3d45] bg-[#1c1e22] p-3"
              >
                <div className="font-semibold text-white">محدودیت میز وکیوم / ممبران</div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <label className="space-y-1">
                    <span className="text-[10.5px] text-[#c4c9d4]">
                      حداکثر عرض میز وکیوم ({displayUnit})
                    </span>
                    <StudioNumberInput
                      variant="raw"
                      displayUnit={displayUnit}
                      minExclusive={0}
                      data-testid="workshop-vacuum-width"
                      value={firstVacuum.widthMm}
                      onCommit={(mm) =>
                        updateWorkshopStandards((prev) => ({
                          ...prev,
                          vacuumBedLimits: {
                            ...(prev.vacuumBedLimits ?? {}),
                            [firstVacuumKey]: {
                              ...firstVacuum,
                              widthMm: mm,
                            },
                          },
                        }))
                      }
                      className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-2 font-mono text-xs text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10.5px] text-[#c4c9d4]">
                      حداکثر طول میز وکیوم ({displayUnit})
                    </span>
                    <StudioNumberInput
                      variant="raw"
                      displayUnit={displayUnit}
                      minExclusive={0}
                      data-testid="workshop-vacuum-height"
                      value={firstVacuum.heightMm}
                      onCommit={(mm) =>
                        updateWorkshopStandards((prev) => ({
                          ...prev,
                          vacuumBedLimits: {
                            ...(prev.vacuumBedLimits ?? {}),
                            [firstVacuumKey]: {
                              ...firstVacuum,
                              heightMm: mm,
                            },
                          },
                        }))
                      }
                      className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-2 font-mono text-xs text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10.5px] text-[#c4c9d4]">
                      اضافه‌سایز هر لبه وکیوم ({displayUnit})
                    </span>
                    <StudioNumberInput
                      variant="raw"
                      displayUnit={displayUnit}
                      min={0}
                      data-testid="workshop-vacuum-oversize"
                      value={firstVacuum.oversizePerSideMm ?? std.vacuumOversizePerSideMm ?? 5}
                      onCommit={(mm) =>
                        updateWorkshopStandards((prev) => ({
                          ...prev,
                          vacuumOversizePerSideMm: mm,
                          vacuumBedLimits: {
                            ...(prev.vacuumBedLimits ?? {}),
                            [firstVacuumKey]: {
                              ...firstVacuum,
                              oversizePerSideMm: mm,
                            },
                          },
                        }))
                      }
                      className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-2 font-mono text-xs text-white"
                    />
                  </label>
                </div>
              </div>
            )}

            {std && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <label className="space-y-1 rounded border border-[#3a3d45] bg-[#1c1e22] p-2.5">
                  <span className="text-[10.5px] text-[#c4c9d4]">حداقل گوشت باقی‌مانده (mm)</span>
                  <StudioNumberInput
                    variant="raw"
                    min={0}
                    value={std.minRemainingWebMm}
                    onCommit={(mm) =>
                      updateWorkshopStandards((prev) => ({ ...prev, minRemainingWebMm: mm }))
                    }
                    className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-2 font-mono text-xs text-white"
                  />
                </label>
                <label className="space-y-1 rounded border border-[#3a3d45] bg-[#1c1e22] p-2.5">
                  <span className="text-[10.5px] text-[#c4c9d4]">لقی شیار مونتاژ (mm)</span>
                  <StudioNumberInput
                    variant="raw"
                    min={0}
                    value={std.slotClearanceMm}
                    onCommit={(mm) =>
                      updateWorkshopStandards((prev) => ({ ...prev, slotClearanceMm: mm }))
                    }
                    className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-2 font-mono text-xs text-white"
                  />
                </label>
                <label className="space-y-1 rounded border border-[#3a3d45] bg-[#1c1e22] p-2.5">
                  <span className="text-[10.5px] text-[#c4c9d4]">اضافه‌سایز پرس هر لبه (mm)</span>
                  <StudioNumberInput
                    variant="raw"
                    min={0}
                    value={std.pressOversizePerSideMm}
                    onCommit={(mm) =>
                      updateWorkshopStandards((prev) => ({
                        ...prev,
                        pressOversizePerSideMm: mm,
                      }))
                    }
                    className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-2 font-mono text-xs text-white"
                  />
                </label>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#3a3d45] pt-3">
              <Button
                type="button"
                variant="outline"
                data-testid="workshop-preview-diff-btn"
                onClick={() => handlePreviewStandardsUpgrade()}
                className="gap-1.5 border-[#454a54] bg-[#1c1e22] text-xs text-[#e5e7eb]"
              >
                <GitCompare className="size-3.5 text-[#38bdf8]" />
                <span>مقایسه تفاوت نسخه پروژه با کارگاه</span>
              </Button>
              <Button
                type="button"
                disabled={!canCalibrate}
                data-testid="workshop-save-server-btn"
                onClick={() => void handleSaveWorkshopToServer()}
                className="bg-[#0284c7] text-xs font-semibold text-white hover:bg-[#0ea5e9]"
              >
                ذخیره تنظیمات کارگاه
              </Button>
            </div>

            {pendingCalibrationResetAction && (
              <div
                data-testid="workshop-calibration-reset-warning"
                className="space-y-2 rounded border border-amber-500/50 bg-amber-950/50 p-3 text-xs text-amber-100"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-400" />
                  <div className="space-y-1">
                    <div className="font-semibold text-amber-200">
                      هشدار: ذخیره نسخه جدید باعث پاک شدن کالیبراسیون فعلی می‌شود
                    </div>
                    <p className="text-[11px] text-amber-100/90">
                      با ذخیره تنظیمات جدید، وضعیت کالیبراسیون کارگاه به حالت پیش‌فرض (آزمایشی) بازمی‌گردد و لازم است پس از ذخیره مجدداً کالیبراسیون ثبت شود.
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    data-testid="workshop-calibration-reset-cancel-btn"
                    onClick={() => setPendingCalibrationResetAction(null)}
                    className="border-[#454a54] bg-[#24262b] text-xs text-[#e5e7eb]"
                  >
                    انصراف
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    data-testid="workshop-calibration-reset-confirm-btn"
                    onClick={() => {
                      if (pendingCalibrationResetAction.kind === "save") {
                        void executeSaveWorkshopToServer();
                      } else {
                        void executeRestoreServerVersion(
                          pendingCalibrationResetAction.targetStandards,
                          pendingCalibrationResetAction.sourceVersion,
                        );
                      }
                    }}
                    className="bg-amber-600 text-xs font-semibold text-white hover:bg-amber-500"
                  >
                    تأیید و ذخیره (پاک شدن کالیبراسیون)
                  </Button>
                </div>
              </div>
            )}

            {saveWorkshopMessage && (
              <div className="text-[11px] text-[#7dd3fc]">{saveWorkshopMessage}</div>
            )}

            {/* Version History Section */}
            <div
              data-testid="workshop-versions-history"
              className="space-y-2 rounded border border-[#3a3d45] bg-[#1c1e22] p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-semibold text-white">
                  <History className="size-3.5 text-[#38bdf8]" />
                  <span>تاریخچه نسخه‌های استاندارد کارگاه</span>
                </div>
                <span className="font-mono text-[10px] text-[#9ca3af]">
                  {(serverSettings?.versions ?? []).length} نسخه
                </span>
              </div>
              {!(serverSettings?.versions && serverSettings.versions.length > 0) ? (
                <p className="text-[10.5px] text-[#9ca3af]">
                  هنوز نسخه‌ای روی سرور ثبت نشده است.
                </p>
              ) : (
                <div className="max-h-48 space-y-1.5 overflow-y-auto">
                  {serverSettings.versions.map((ver) => (
                    <div
                      key={ver.version}
                      data-testid={`workshop-version-row-${ver.version}`}
                      className={cn(
                        "flex flex-wrap items-center justify-between gap-2 rounded border p-2 text-[10.5px]",
                        ver.isActive
                          ? "border-[#38bdf8]/50 bg-[#0c4a6e]/20"
                          : "border-[#3a3d45] bg-[#24262b]/70",
                      )}
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span dir="ltr" className="font-mono font-bold text-white">
                            v{ver.version}
                          </span>
                          {ver.isActive && (
                            <span className="rounded border border-sky-500/40 bg-sky-500/15 px-1.5 py-0.2 text-[9.5px] text-sky-300">
                              فعال
                            </span>
                          )}
                          <span
                            className={cn(
                              "rounded border px-1.5 py-0.2 text-[9.5px]",
                              ver.calibrationStatus === "MATERIAL_VERIFIED"
                                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                                : ver.calibrationStatus === "WORKSHOP_VERIFIED"
                                  ? "border-sky-500/40 bg-sky-500/15 text-sky-300"
                                  : "border-amber-500/40 bg-amber-500/15 text-amber-300",
                            )}
                          >
                            {ver.calibrationStatus === "MATERIAL_VERIFIED"
                              ? "کولیس"
                              : ver.calibrationStatus === "WORKSHOP_VERIFIED"
                                ? "کارگاهی"
                                : "آزمایشی"}
                          </span>
                        </div>
                        {(ver.calibratedByName || ver.calibrationNote) && (
                          <div className="text-[10px] text-[#9ca3af]">
                            {ver.calibratedByName ? `${ver.calibratedByName}: ` : ""}
                            {ver.calibrationNote ?? ""}
                          </div>
                        )}
                      </div>
                      {ver.standards && (
                        <div className="flex flex-wrap items-center gap-1">
                          <button
                            type="button"
                            data-testid={`workshop-version-diff-${ver.version}`}
                            onClick={() => handlePreviewStandardsUpgrade(ver.standards, ver.version)}
                            className="rounded border border-[#454a54] bg-[#24262b] px-2 py-0.5 text-[10px] text-[#e5e7eb] hover:border-[#38bdf8]"
                          >
                            مقایسه با پروژه
                          </button>
                          <button
                            type="button"
                            data-testid={`workshop-version-apply-${ver.version}`}
                            onClick={() => {
                              upgradeWorkshopStandards(ver.standards!);
                              updateProjectSettings({ standardsVersion: ver.version });
                            }}
                            className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-300 hover:bg-emerald-500/25"
                          >
                            اعمال در پروژه
                          </button>
                          {!ver.isActive && canCalibrate && (
                            <button
                              type="button"
                              disabled={versionBusy}
                              data-testid={`workshop-version-restore-${ver.version}`}
                              onClick={() => void handleRestoreServerVersion(ver.standards!, ver.version)}
                              className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-300 hover:bg-amber-500/25 disabled:opacity-50"
                            >
                              بازگردانی به سرور
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {diffEntries !== null && (
              <div
                data-testid="workshop-standards-diff-panel"
                className="space-y-2 rounded border border-sky-500/40 bg-[#1c1e22] p-3"
              >
                <div className="font-semibold text-white">
                  تفاوت استانداردهای پروژه فعلی با نسخه جدید کارگاه ({diffEntries.length} مورد)
                </div>
                {diffEntries.length === 0 ? (
                  <div className="flex items-center gap-1.5 text-emerald-300">
                    <CheckCircle2 className="size-4" />
                    <span>این پروژه با آخرین استاندارد کارگاه هماهنگ است.</span>
                  </div>
                ) : (
                  <>
                    <ul className="max-h-36 space-y-1 overflow-auto text-[11px] text-[#c4c9d4]">
                      {diffEntries.slice(0, 12).map((d) => (
                        <li key={d.path} className="flex items-center justify-between gap-2">
                          <span>{formatDiffPathFa(d.path)}</span>
                          <span dir="ltr" style={{ unicodeBidi: "isolate" }} className="font-mono text-[#7dd3fc]">
                            {String(d.before)} → {String(d.after)}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setDiffEntries(null)}
                        className="border-[#454a54] bg-[#24262b] text-xs"
                      >
                        انصراف
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        data-testid="workshop-apply-upgrade-btn"
                        onClick={handleApplyStandardsUpgrade}
                        className="bg-[#0f766e] text-xs font-semibold text-white"
                      >
                        تأیید و ارتقای این پروژه
                      </Button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {/* RBAC Calibration Modal */}
        {calibrateModalOpen && (
          <div
            data-testid="workshop-calibrate-modal"
            className="mt-2 space-y-3 rounded-lg border border-[#38bdf8]/50 bg-[#1b1f26] p-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <span className="font-bold text-white">تأیید رسمی کالیبراسیون کارگاه</span>
              <button
                type="button"
                onClick={() => setCalibrateModalOpen(false)}
                className="text-[#9ca3af] hover:text-white"
              >
                بستن
              </button>
            </div>
            {!canCalibrate ? (
              <div
                data-testid="calibrate-rbac-blocked"
                className="rounded border border-rose-500/40 bg-rose-950/40 px-2.5 py-2 text-rose-200"
              >
                تغییر وضعیت کالیبراسیون کارگاه فقط برای مدیر یا مدیر تولید مجاز است.
              </div>
            ) : (
              <div className="space-y-2">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <label className="space-y-1">
                    <span className="text-[10.5px] text-[#c4c9d4]">بخش مورد کالیبراسیون</span>
                    <select
                      data-testid="calibrate-target-select"
                      value={calibrateTarget}
                      onChange={(e) =>
                        setCalibrateTarget(e.target.value as typeof calibrateTarget)
                      }
                      className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-2 text-xs text-white"
                    >
                      <option value="all">تمام استانداردهای کارگاه</option>
                      <option value="sheetLimits">ابعاد ورق مرجع</option>
                      <option value="cncBedLimits">میز CNC و ابزار</option>
                      <option value="materialLimits">محدودیت متریال</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10.5px] text-[#c4c9d4]">سطح تأیید کالیبراسیون</span>
                    <select
                      data-testid="calibrate-status-select"
                      value={calibrateStatus}
                      onChange={(e) =>
                        setCalibrateStatus(e.target.value as typeof calibrateStatus)
                      }
                      className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-2 text-xs text-white"
                    >
                      <option value="WORKSHOP_VERIFIED">تأیید کارگاهی</option>
                      <option value="MATERIAL_VERIFIED">تأیید کامل با کولیس</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10.5px] text-[#c4c9d4]">اندازه کولیس واقعی (mm)</span>
                    <StudioNumberInput
                      variant="raw"
                      data-testid="calibrate-caliper-input"
                      minExclusive={0}
                      value={caliperMm}
                      onCommit={(mm) => {
                        setCaliperMm(mm);
                        if (mm > 0) setCalibrateStatus("MATERIAL_VERIFIED");
                      }}
                      className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-2 font-mono text-xs text-white"
                    />
                  </label>
                </div>
                <input
                  type="text"
                  data-testid="calibrate-note-input"
                  value={calibrateNote}
                  onChange={(e) => setCalibrateNote(e.target.value)}
                  placeholder="یادداشت کنترل‌کننده (اختیاری)..."
                  className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-2 text-xs text-white"
                />
                {calibrateError && <div className="text-rose-400">{calibrateError}</div>}
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={calibrateBusy}
                    data-testid="calibrate-confirm-btn"
                    onClick={() => void handleSubmitCalibration()}
                    className="bg-[#0f766e] text-xs font-semibold text-white"
                  >
                    {calibrateBusy ? "در حال ثبت..." : "ثبت کالیبراسیون در سرور"}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
