"use client";

import * as React from "react";
import {
  CABINET_CALC_PRESETS,
  type CabinetCalcPresetKey,
  type CabinetCalcSettings,
  type CabinetCalcSettingsPatch,
  defaultCabinetCalcSettings,
  exportCabinetCalcToJson,
  importCabinetCalcFromJson,
  mergeCabinetCalcSettings,
  resolveCabinetCalcSettings,
  solveCabinetBoxUnit,
  type WorkshopStandards,
} from "@warehouse-os/wood-engine";
import {
  Calculator,
  Download,
  RotateCcw,
  Save,
  Sparkles,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatNumberFa } from "@/lib/format";
import { updateWorkshopEngineeringSettings } from "@/lib/studio-free-entry-api";
import { StudioNumberInput } from "./StudioNumberInput";
import type { StudioDisplayUnit } from "./shorthand-parser";

type CalcCategoryKey =
  | "units"
  | "carcass"
  | "doors"
  | "drawersAndHardware"
  | "edgeAndCutting"
  | "accessoriesAndLighting";

const CATEGORY_TABS: readonly { key: CalcCategoryKey; labelFa: string }[] = [
  { key: "units", labelFa: "ابعاد یونیت‌ها و پاخور" },
  { key: "carcass", labelFa: "بدنه، تیرک و فیبر" },
  { key: "doors", labelFa: "درب، بادخور و گولا" },
  { key: "drawersAndHardware", labelFa: "کشو و یراق (ریل/لولا)" },
  { key: "edgeAndCutting", labelFa: "نوارچسبان، برش و پرت" },
  { key: "accessoriesAndLighting", labelFa: "زیرچراغ، فیتینگ، سینک و LED" },
];

export interface CabinetCalcSettingsPanelProps {
  workshopStandards?: WorkshopStandards;
  projectCabinetCalc?: CabinetCalcSettingsPatch;
  canSaveWorkshop: boolean;
  serverVersion: number;
  onUpdateWorkshopStandards: (next: WorkshopStandards) => void;
  onUpdateProjectCabinetCalc: (next: CabinetCalcSettingsPatch | undefined) => void;
  onServerSaved?: (nextVersion: number) => void;
}

export function CabinetCalcSettingsPanel({
  workshopStandards,
  projectCabinetCalc,
  canSaveWorkshop,
  serverVersion,
  onUpdateWorkshopStandards,
  onUpdateProjectCabinetCalc,
  onServerSaved,
}: CabinetCalcSettingsPanelProps): React.JSX.Element {
  const [unit, setUnit] = React.useState<StudioDisplayUnit>("cm");
  const [scope, setScope] = React.useState<"workshop" | "project">("workshop");
  const [activeCat, setActiveCat] = React.useState<CalcCategoryKey>("units");
  const [busy, setBusy] = React.useState(false);
  const [statusMessage, setStatusMessage] = React.useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const activeSettings: CabinetCalcSettings = React.useMemo(
    () =>
      scope === "project"
        ? resolveCabinetCalcSettings(workshopStandards, { cabinetCalc: projectCabinetCalc })
        : resolveCabinetCalcSettings(workshopStandards),
    [scope, workshopStandards, projectCabinetCalc],
  );

  const commitPatch = React.useCallback(
    (patch: CabinetCalcSettingsPatch) => {
      setStatusMessage(null);
      if (scope === "project") {
        const nextProject = mergeCabinetCalcSettings(
          resolveCabinetCalcSettings(workshopStandards),
          {
            units: { ...(projectCabinetCalc?.units ?? {}), ...(patch.units ?? {}) },
            carcass: { ...(projectCabinetCalc?.carcass ?? {}), ...(patch.carcass ?? {}) },
            doors: { ...(projectCabinetCalc?.doors ?? {}), ...(patch.doors ?? {}) },
            drawersAndHardware: {
              ...(projectCabinetCalc?.drawersAndHardware ?? {}),
              ...(patch.drawersAndHardware ?? {}),
            },
            edgeAndCutting: {
              ...(projectCabinetCalc?.edgeAndCutting ?? {}),
              ...(patch.edgeAndCutting ?? {}),
            },
            accessoriesAndLighting: {
              ...(projectCabinetCalc?.accessoriesAndLighting ?? {}),
              ...(patch.accessoriesAndLighting ?? {}),
            },
          },
        );
        onUpdateProjectCabinetCalc(nextProject);
        return;
      }

      if (!workshopStandards) return;
      const merged = mergeCabinetCalcSettings(
        resolveCabinetCalcSettings(workshopStandards),
        patch,
      );
      onUpdateWorkshopStandards({
        ...workshopStandards,
        cabinetCalc: merged,
      });
    },
    [
      scope,
      workshopStandards,
      projectCabinetCalc,
      onUpdateProjectCabinetCalc,
      onUpdateWorkshopStandards,
    ],
  );

  const applyPreset = (key: CabinetCalcPresetKey) => {
    const preset = CABINET_CALC_PRESETS[key];
    setStatusMessage({
      ok: true,
      text: `پریست «${preset.labelFa}» روی پیش‌نویس اعمال شد؛ برای ذخیره دائمی دکمه «ذخیره» را بزنید.`,
    });
    if (scope === "project") {
      onUpdateProjectCabinetCalc(preset.settings);
    } else if (workshopStandards) {
      onUpdateWorkshopStandards({
        ...workshopStandards,
        cabinetCalc: preset.settings,
      });
    }
  };

  const handleResetDefaults = () => {
    const defaults = defaultCabinetCalcSettings();
    if (scope === "project") {
      onUpdateProjectCabinetCalc(undefined);
      setStatusMessage({ ok: true, text: "بازنویسی پروژه پاک شد و از استاندارد کارگاه ارث‌بری می‌کند." });
    } else if (workshopStandards) {
      onUpdateWorkshopStandards({
        ...workshopStandards,
        cabinetCalc: defaults,
      });
      setStatusMessage({ ok: true, text: "تمامی پارامترها به مقادیر پیش‌فرض سیستم برگشتند." });
    }
  };

  const handleExportJson = () => {
    const json = exportCabinetCalcToJson(activeSettings);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `kardo-cabinet-settings-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMessage({ ok: true, text: "فایل تنظیمات JSON ذخیره (دانلود) شد." });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const imported = importCabinetCalcFromJson(text);
      if (scope === "project") {
        onUpdateProjectCabinetCalc(imported);
      } else if (workshopStandards) {
        onUpdateWorkshopStandards({
          ...workshopStandards,
          cabinetCalc: imported,
        });
      }
      setStatusMessage({ ok: true, text: `فایل «${file.name}» با موفقیت بارگذاری و اعمال شد.` });
    } catch (err: unknown) {
      setStatusMessage({
        ok: false,
        text: err instanceof Error ? err.message : "خطا در خواندن فایل تنظیمات.",
      });
    }
  };

  const handleSave = async () => {
    if (scope === "project") {
      setStatusMessage({ ok: true, text: "تنظیمات پروژه فعلی ذخیره و روی تمام محاسبات اعمال شد." });
      return;
    }
    if (!workshopStandards) return;
    setBusy(true);
    setStatusMessage(null);
    try {
      const res = await updateWorkshopEngineeringSettings(
        {
          ...workshopStandards,
          cabinetCalc: activeSettings,
        },
        serverVersion,
      );
      const nextVer = res.version ?? serverVersion + 1;
      onServerSaved?.(nextVer);
      setStatusMessage({
        ok: true,
        text: `تنظیمات محاسباتی با موفقیت روی سرور کاردو ذخیره شد (نسخه ${nextVer}).`,
      });
    } catch (err: unknown) {
      setStatusMessage({
        ok: false,
        text:
          err instanceof Error
            ? err.message
            : "خطا در ذخیره سرور؛ تغییرات روی پیش‌نویس فعلی اعمال شدند.",
      });
    } finally {
      setBusy(false);
    }
  };

  // Live preview calculations across 4 representative units
  const livePreview = React.useMemo(() => {
    const base = solveCabinetBoxUnit(
      { unitType: "BASE", widthMm: 800, doorCount: 2, framedDoor: true },
      activeSettings,
    );
    const wall = solveCabinetBoxUnit(
      { unitType: "WALL", widthMm: 800, doorCount: 2 },
      activeSettings,
    );
    const drawer = solveCabinetBoxUnit(
      { unitType: "DRAWER", widthMm: 600, drawerCount: 3 },
      activeSettings,
    );
    const sink = solveCabinetBoxUnit(
      { unitType: "SINK", widthMm: 900, doorCount: 2 },
      activeSettings,
    );
    return { base, wall, drawer, sink };
  }, [activeSettings]);

  const unitLabel = unit === "cm" ? "cm" : "mm";

  const renderLengthField = (
    testId: string,
    labelFa: string,
    valueMm: number,
    onCommitMm: (mm: number) => void,
    opts?: { allowNegative?: boolean; min?: number },
  ) => (
    <label
      key={testId}
      className="flex items-center justify-between gap-2 rounded border border-[#3a3d45] bg-[#1c1e22] px-2.5 py-1.5"
    >
      <span className="text-[11px] text-[#e5e7eb]">{labelFa}</span>
      <div className="flex items-center gap-1.5">
        <StudioNumberInput
          variant="raw"
          data-testid={testId}
          displayUnit={unit}
          allowNegative={opts?.allowNegative}
          min={opts?.min ?? (opts?.allowNegative ? -200 : 0)}
          value={valueMm}
          onCommit={onCommitMm}
          className="h-7 w-20 rounded border border-[#454a54] bg-[#24262b] px-2 text-center font-mono text-xs text-white"
        />
        <span className="w-6 text-left font-mono text-[10px] text-[#fbbf24]">{unitLabel}</span>
      </div>
    </label>
  );

  const renderScalarField = (
    testId: string,
    labelFa: string,
    value: number,
    suffix: string,
    onCommit: (val: number) => void,
    opts?: { min?: number; max?: number; integer?: boolean },
  ) => (
    <label
      key={testId}
      className="flex items-center justify-between gap-2 rounded border border-[#3a3d45] bg-[#1c1e22] px-2.5 py-1.5"
    >
      <span className="text-[11px] text-[#e5e7eb]">{labelFa}</span>
      <div className="flex items-center gap-1.5">
        <StudioNumberInput
          variant="raw"
          data-testid={testId}
          min={opts?.min ?? 0}
          max={opts?.max}
          integer={opts?.integer}
          value={value}
          onCommit={onCommit}
          className="h-7 w-20 rounded border border-[#454a54] bg-[#24262b] px-2 text-center font-mono text-xs text-white"
        />
        <span className="w-6 text-left font-mono text-[10px] text-[#38bdf8]">{suffix}</span>
      </div>
    </label>
  );

  const renderCheckbox = (
    testId: string,
    labelFa: string,
    checked: boolean,
    onChange: (next: boolean) => void,
  ) => (
    <label
      key={testId}
      className="flex cursor-pointer items-center justify-between gap-2 rounded border border-[#3a3d45] bg-[#1c1e22] px-2.5 py-2"
    >
      <span className="text-[11px] text-[#e5e7eb]">{labelFa}</span>
      <input
        type="checkbox"
        data-testid={testId}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 accent-[#10b981]"
      />
    </label>
  );

  const fmtDim = (wMm: number, hMm: number) =>
    unit === "cm"
      ? `${Math.round(wMm) / 10} × ${Math.round(hMm) / 10} cm`
      : `${Math.round(wMm)} × ${Math.round(hMm)} mm`;

  return (
    <div className="space-y-3 text-xs" data-testid="cabinet-calc-settings-panel">
      {/* Top Controls: Presets + Unit + Scope */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#3a3d45] bg-[#1c1e22] p-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#fbbf24]">
            <Sparkles className="size-3.5" />
            <span>پریست آماده:</span>
          </span>
          {(Object.keys(CABINET_CALC_PRESETS) as CabinetCalcPresetKey[]).map((key) => {
            const p = CABINET_CALC_PRESETS[key];
            return (
              <button
                key={key}
                type="button"
                data-testid={`calc-preset-${key}`}
                title={p.descriptionFa}
                onClick={() => applyPreset(key)}
                className="rounded border border-[#454a54] bg-[#24262b] px-2 py-1 text-[10.5px] text-[#e5e7eb] hover:border-[#38bdf8] hover:text-white"
              >
                {p.labelFa}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded border border-[#454a54] bg-[#24262b] p-0.5 text-[10.5px]">
            <button
              type="button"
              data-testid="calc-unit-cm"
              onClick={() => setUnit("cm")}
              className={cn(
                "rounded px-2 py-0.5 font-mono",
                unit === "cm" ? "bg-[#0f766e] text-white" : "text-[#c4c9d4]",
              )}
            >
              cm
            </button>
            <button
              type="button"
              data-testid="calc-unit-mm"
              onClick={() => setUnit("mm")}
              className={cn(
                "rounded px-2 py-0.5 font-mono",
                unit === "mm" ? "bg-[#0f766e] text-white" : "text-[#c4c9d4]",
              )}
            >
              mm
            </button>
          </div>

          <div className="inline-flex rounded border border-[#454a54] bg-[#24262b] p-0.5 text-[10.5px]">
            <button
              type="button"
              data-testid="calc-scope-workshop"
              onClick={() => setScope("workshop")}
              className={cn(
                "rounded px-2 py-0.5",
                scope === "workshop" ? "bg-[#0284c7] text-white" : "text-[#c4c9d4]",
              )}
            >
              استاندارد کارگاه
            </button>
            <button
              type="button"
              data-testid="calc-scope-project"
              onClick={() => setScope("project")}
              className={cn(
                "rounded px-2 py-0.5",
                scope === "project" ? "bg-[#7c3aed] text-white" : "text-[#c4c9d4]",
              )}
            >
              پروژه فعلی
            </button>
          </div>
        </div>
      </div>

      {/* Category Navigation */}
      <div className="flex flex-wrap gap-1.5 border-b border-[#3a3d45] pb-2">
        {CATEGORY_TABS.map((cat) => (
          <button
            key={cat.key}
            type="button"
            data-testid={`calc-cat-${cat.key}`}
            onClick={() => setActiveCat(cat.key)}
            className={cn(
              "rounded border px-2.5 py-1 text-[11px] font-medium",
              activeCat === cat.key
                ? "border-[#fbbf24] bg-[#fbbf24]/15 text-[#fbbf24]"
                : "border-[#3a3d45] bg-[#1c1e22] text-[#c4c9d4] hover:text-white",
            )}
          >
            {cat.labelFa}
          </button>
        ))}
      </div>

      {/* Category Fields */}
      {activeCat === "units" && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {renderLengthField("calc-boardThicknessMm", "ضخامت ورق", activeSettings.units.boardThicknessMm, (v) =>
            commitPatch({ units: { boardThicknessMm: v } }),
          )}
          {renderLengthField("calc-plinthHeightMm", "ارتفاع پایه زمینی (پاخور)", activeSettings.units.plinthHeightMm, (v) =>
            commitPatch({ units: { plinthHeightMm: v } }),
          )}
          {renderLengthField("calc-plinthSetbackMm", "عقب‌نشینی پاخور از جلو", activeSettings.units.plinthSetbackMm, (v) =>
            commitPatch({ units: { plinthSetbackMm: v } }),
          )}
          {renderLengthField("calc-baseHeightMm", "ارتفاع پیش‌فرض زمینی و اپن", activeSettings.units.baseHeightMm, (v) =>
            commitPatch({ units: { baseHeightMm: v } }),
          )}
          {renderLengthField("calc-wallHeightMm", "ارتفاع پیش‌فرض دیواری", activeSettings.units.wallHeightMm, (v) =>
            commitPatch({ units: { wallHeightMm: v } }),
          )}
          {renderLengthField("calc-tallHeightMm", "ارتفاع پیش‌فرض قدی / سوپرمارکت", activeSettings.units.tallHeightMm, (v) =>
            commitPatch({ units: { tallHeightMm: v } }),
          )}
          {renderLengthField("calc-coffeeBarHeightMm", "ارتفاع پیش‌فرض کافی‌بار", activeSettings.units.coffeeBarHeightMm, (v) =>
            commitPatch({ units: { coffeeBarHeightMm: v } }),
          )}
          {renderLengthField("calc-baseDepthMm", "عرض (عمق) پیش‌فرض زمینی", activeSettings.units.baseDepthMm, (v) =>
            commitPatch({ units: { baseDepthMm: v } }),
          )}
          {renderLengthField("calc-wallDepthMm", "عرض (عمق) پیش‌فرض دیواری", activeSettings.units.wallDepthMm, (v) =>
            commitPatch({ units: { wallDepthMm: v } }),
          )}
          {renderLengthField("calc-openDepthMm", "عرض (عمق) پیش‌فرض اپن", activeSettings.units.openDepthMm, (v) =>
            commitPatch({ units: { openDepthMm: v } }),
          )}
          {renderLengthField("calc-tallDepthMm", "عرض (عمق) پیش‌فرض قدی", activeSettings.units.tallDepthMm, (v) =>
            commitPatch({ units: { tallDepthMm: v } }),
          )}
          {renderLengthField("calc-islandDepthMm", "عرض (عمق) پیش‌فرض جزیره", activeSettings.units.islandDepthMm, (v) =>
            commitPatch({ units: { islandDepthMm: v } }),
          )}
          {renderLengthField("calc-countertopThicknessMm", "ضخامت صفحه کانتر", activeSettings.units.countertopThicknessMm, (v) =>
            commitPatch({ units: { countertopThicknessMm: v } }),
          )}
          {renderLengthField("calc-countertopFrontOverhangMm", "لب‌پر جلوی صفحه کانتر", activeSettings.units.countertopFrontOverhangMm, (v) =>
            commitPatch({ units: { countertopFrontOverhangMm: v } }),
          )}
          {renderLengthField("calc-countertopSideOverhangMm", "لب‌پر بغل صفحه کانتر", activeSettings.units.countertopSideOverhangMm, (v) =>
            commitPatch({ units: { countertopSideOverhangMm: v } }),
          )}
          {renderLengthField("calc-backsplashHeightMm", "فاصله استاندارد بین‌کابینتی", activeSettings.units.backsplashHeightMm, (v) =>
            commitPatch({ units: { backsplashHeightMm: v } }),
          )}
        </div>
      )}

      {activeCat === "carcass" && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <label className="flex items-center justify-between gap-2 rounded border border-[#3a3d45] bg-[#1c1e22] px-2.5 py-1.5">
              <span className="text-[11px] text-[#e5e7eb]">روش مونتاژ کف/طاق</span>
              <select
                data-testid="calc-bottomMountMode"
                value={activeSettings.carcass.bottomMountMode}
                onChange={(e) =>
                  commitPatch({
                    carcass: {
                      bottomMountMode: e.target.value as CabinetCalcSettings["carcass"]["bottomMountMode"],
                    },
                  })
                }
                className="h-7 rounded border border-[#454a54] bg-[#24262b] px-2 text-[11px] text-white"
              >
                <option value="UNDER_SIDES">کف زیر دیواره (رایج)</option>
                <option value="BETWEEN_SIDES">کف بین دیواره‌ها</option>
              </select>
            </label>

            <label className="flex items-center justify-between gap-2 rounded border border-[#3a3d45] bg-[#1c1e22] px-2.5 py-1.5">
              <span className="text-[11px] text-[#e5e7eb]">روش نصب پشت‌کار</span>
              <select
                data-testid="calc-backMountMode"
                value={activeSettings.carcass.backMountMode}
                onChange={(e) =>
                  commitPatch({
                    carcass: {
                      backMountMode: e.target.value as CabinetCalcSettings["carcass"]["backMountMode"],
                    },
                  })
                }
                className="h-7 rounded border border-[#454a54] bg-[#24262b] px-2 text-[11px] text-white"
              >
                <option value="GROOVED">شیارخور</option>
                <option value="NAILED">تاکر/میخی پشت</option>
                <option value="INSET">توکار هم‌سطح</option>
              </select>
            </label>

            <label className="flex items-center justify-between gap-2 rounded border border-[#3a3d45] bg-[#1c1e22] px-2.5 py-1.5">
              <span className="text-[11px] text-[#e5e7eb]">اتصال بدنه (CNC)</span>
              <select
                data-testid="calc-carcassJoineryMethod"
                value={activeSettings.carcass.carcassJoineryMethod}
                onChange={(e) =>
                  commitPatch({
                    carcass: {
                      carcassJoineryMethod: e.target.value as CabinetCalcSettings["carcass"]["carcassJoineryMethod"],
                    },
                  })
                }
                className="h-7 rounded border border-[#454a54] bg-[#24262b] px-2 text-[11px] text-white"
              >
                <option value="SCREW">پیچ کارگاهی</option>
                <option value="ELITE_CAM">الیت / مینفیکس</option>
                <option value="DOWEL">دوبل / کام‌وزبانه</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {renderLengthField("calc-topRailWidthMm", "پهنای تیرک‌ها", activeSettings.carcass.topRailWidthMm, (v) =>
              commitPatch({ carcass: { topRailWidthMm: v } }),
            )}
            {renderLengthField("calc-doubleRailAndMullionWidthMm", "پهنای تیرک دوبل و وادار", activeSettings.carcass.doubleRailAndMullionWidthMm, (v) =>
              commitPatch({ carcass: { doubleRailAndMullionWidthMm: v } }),
            )}
            {renderLengthField("calc-baseShelfDepthDeductionMm", "کسری طبقه زمینی", activeSettings.carcass.baseShelfDepthDeductionMm, (v) =>
              commitPatch({ carcass: { baseShelfDepthDeductionMm: v } }),
            )}
            {renderLengthField("calc-wallShelfDepthDeductionMm", "کسری طبقه دیواری", activeSettings.carcass.wallShelfDepthDeductionMm, (v) =>
              commitPatch({ carcass: { wallShelfDepthDeductionMm: v } }),
            )}
            {renderLengthField(
              "calc-wallBottomTopDiffMm",
              "اختلاف کف و طاق دیواری",
              activeSettings.carcass.wallBottomTopDiffMm,
              (v) => commitPatch({ carcass: { wallBottomTopDiffMm: v } }),
              { allowNegative: true },
            )}
            {renderLengthField("calc-backThicknessMm", "ضخامت قطعه پشت یونیت‌ها (سه میل)", activeSettings.carcass.backThicknessMm, (v) =>
              commitPatch({ carcass: { backThicknessMm: v } }),
            )}
            {renderLengthField("calc-backGrooveDepthMm", "عمق شیار فیبر پشت", activeSettings.carcass.backGrooveDepthMm, (v) =>
              commitPatch({ carcass: { backGrooveDepthMm: v } }),
            )}
            {renderLengthField("calc-backSetbackMm", "فاصله شیار فیبر از لبه پشت", activeSettings.carcass.backSetbackMm, (v) =>
              commitPatch({ carcass: { backSetbackMm: v } }),
            )}
            {renderLengthField("calc-backWidthDeductionMm", "اختلاف طول بدنه و طول فیبر", activeSettings.carcass.backWidthDeductionMm, (v) =>
              commitPatch({ carcass: { backWidthDeductionMm: v } }),
            )}
            {renderLengthField("calc-backHeightDeductionBaseMm", "اختلاف ارتفاع بدنه و فیبر زمینی", activeSettings.carcass.backHeightDeductionBaseMm, (v) =>
              commitPatch({ carcass: { backHeightDeductionBaseMm: v } }),
            )}
            {renderLengthField("calc-backHeightDeductionWallMm", "اختلاف ارتفاع بدنه و فیبر دیواری", activeSettings.carcass.backHeightDeductionWallMm, (v) =>
              commitPatch({ carcass: { backHeightDeductionWallMm: v } }),
            )}
            {renderLengthField("calc-backHeightDeductionDishRackMm", "اختلاف ارتفاع بدنه و فیبر آبچکان", activeSettings.carcass.backHeightDeductionDishRackMm, (v) =>
              commitPatch({ carcass: { backHeightDeductionDishRackMm: v } }),
            )}
            {renderLengthField("calc-system32FrontSetbackMm", "فاصله سوراخ سیستم ۳۲ از جلو", activeSettings.carcass.system32FrontSetbackMm, (v) =>
              commitPatch({ carcass: { system32FrontSetbackMm: v } }),
            )}
            {renderLengthField("calc-system32PitchMm", "گام سوراخ طبقات (System 32)", activeSettings.carcass.system32PitchMm, (v) =>
              commitPatch({ carcass: { system32PitchMm: v } }),
            )}
          </div>
        </div>
      )}

      {activeCat === "doors" && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="flex items-center justify-between gap-2 rounded border border-[#3a3d45] bg-[#1c1e22] px-2.5 py-1.5">
              <span className="text-[11px] text-[#e5e7eb]">نوع هم‌پوشانی درب روی بدنه</span>
              <select
                data-testid="calc-overlayMode"
                value={activeSettings.doors.overlayMode}
                onChange={(e) =>
                  commitPatch({
                    doors: {
                      overlayMode: e.target.value as CabinetCalcSettings["doors"]["overlayMode"],
                    },
                  })
                }
                className="h-7 rounded border border-[#454a54] bg-[#24262b] px-2 text-[11px] text-white"
              >
                <option value="FULL_OVERLAY">روکار کامل (Full Overlay)</option>
                <option value="HALF_OVERLAY">نیم‌روکار (Half Overlay)</option>
                <option value="INSET">توکار (Inset)</option>
              </select>
            </label>
            {renderCheckbox("calc-golaEnabled", "پروفیل دستگیره مخفی (گولا) فعال شود", activeSettings.doors.golaEnabled, (checked) =>
              commitPatch({ doors: { golaEnabled: checked } }),
            )}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {renderLengthField("calc-widthGapMm", "بادخور عرض درب‌ها", activeSettings.doors.widthGapMm, (v) =>
              commitPatch({ doors: { widthGapMm: v } }),
            )}
            {renderLengthField("calc-baseHeightGapMm", "بادخور ارتفاع درب زمینی", activeSettings.doors.baseHeightGapMm, (v) =>
              commitPatch({ doors: { baseHeightGapMm: v } }),
            )}
            {renderLengthField("calc-wallHeightGapMm", "بادخور ارتفاع درب دیواری", activeSettings.doors.wallHeightGapMm, (v) =>
              commitPatch({ doors: { wallHeightGapMm: v } }),
            )}
            {renderLengthField("calc-golaTopDeductionMm", "کسر ارتفاع درب برای گولای بالا (L)", activeSettings.doors.golaTopDeductionMm, (v) =>
              commitPatch({ doors: { golaTopDeductionMm: v } }),
            )}
            {renderLengthField("calc-golaMiddleDeductionMm", "کسر بین کشوها برای گولای وسط (C)", activeSettings.doors.golaMiddleDeductionMm, (v) =>
              commitPatch({ doors: { golaMiddleDeductionMm: v } }),
            )}
            {renderLengthField("calc-frameRailWidthMm", "پهنای قید درب قابی / شیکر", activeSettings.doors.frameRailWidthMm, (v) =>
              commitPatch({ doors: { frameRailWidthMm: v } }),
            )}
            {renderLengthField("calc-frameRailLengthAdditionMm", "اضافه کن به طول قید درب قابی", activeSettings.doors.frameRailLengthAdditionMm, (v) =>
              commitPatch({ doors: { frameRailLengthAdditionMm: v } }),
            )}
            {renderLengthField("calc-glassThicknessMm", "ضخامت شیشه ویترینی", activeSettings.doors.glassThicknessMm, (v) =>
              commitPatch({ doors: { glassThicknessMm: v } }),
            )}
            {renderLengthField("calc-glassClearanceMm", "لقی شیشه در شیار درب", activeSettings.doors.glassClearanceMm, (v) =>
              commitPatch({ doors: { glassClearanceMm: v } }),
            )}
            {renderScalarField("calc-jPullChamferDeg", "زاویه پخ دستگیره مخفی (J-Pull)", activeSettings.doors.jPullChamferDeg, "°", (v) =>
              commitPatch({ doors: { jPullChamferDeg: v } }),
              { max: 60 },
            )}
            {renderLengthField("calc-jPullGripWidthMm", "عرض دستگیره پخ‌خور", activeSettings.doors.jPullGripWidthMm, (v) =>
              commitPatch({ doors: { jPullGripWidthMm: v } }),
            )}
          </div>
        </div>
      )}

      {activeCat === "drawersAndHardware" && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="flex items-center justify-between gap-2 rounded border border-[#3a3d45] bg-[#1c1e22] px-2.5 py-1.5">
              <span className="text-[11px] text-[#e5e7eb]">نوع ریل پیش‌فرض کشوها</span>
              <select
                data-testid="calc-drawerSlideType"
                value={activeSettings.drawersAndHardware.drawerSlideType}
                onChange={(e) => {
                  const next = e.target.value as CabinetCalcSettings["drawersAndHardware"]["drawerSlideType"];
                  const suggestedClearance =
                    next === "BALL_BEARING" ? 12.7 : next === "TANDEM_UNDERMOUNT" ? 10.5 : 15;
                  commitPatch({
                    drawersAndHardware: {
                      drawerSlideType: next,
                      drawerSlideClearancePerSideMm: suggestedClearance,
                    },
                  });
                }}
                className="h-7 rounded border border-[#454a54] bg-[#24262b] px-2 text-[11px] text-white"
              >
                <option value="BALL_BEARING">ریل ساچمه‌ای ۳ تکه (۱۲.۷ میل/طرف)</option>
                <option value="TANDEM_UNDERMOUNT">ریل مخفی تاندم / بلوم</option>
                <option value="METAL_BOX">کشو باکس فلزی</option>
              </select>
            </label>

            <label className="flex items-center justify-between gap-2 rounded border border-[#3a3d45] bg-[#1c1e22] px-2.5 py-1.5">
              <span className="text-[11px] text-[#e5e7eb]">روش نصب کف کشو</span>
              <select
                data-testid="calc-drawerBottomMountMode"
                value={activeSettings.drawersAndHardware.drawerBottomMountMode}
                onChange={(e) =>
                  commitPatch({
                    drawersAndHardware: {
                      drawerBottomMountMode: e.target.value as CabinetCalcSettings["drawersAndHardware"]["drawerBottomMountMode"],
                    },
                  })
                }
                className="h-7 rounded border border-[#454a54] bg-[#24262b] px-2 text-[11px] text-white"
              >
                <option value="GROOVED">شیارخور داخل دیواره کشو</option>
                <option value="BOTTOM_NAILED">میخی / پیچ از زیر باکس</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {renderLengthField("calc-drawerSlideClearancePerSideMm", "لقی ریل هر سمت کشو", activeSettings.drawersAndHardware.drawerSlideClearancePerSideMm, (v) =>
              commitPatch({ drawersAndHardware: { drawerSlideClearancePerSideMm: v } }),
            )}
            {renderLengthField("calc-drawerBoxSideThicknessMm", "ضخامت دیواره بدنه کشو", activeSettings.drawersAndHardware.drawerBoxSideThicknessMm, (v) =>
              commitPatch({ drawersAndHardware: { drawerBoxSideThicknessMm: v } }),
            )}
            {renderLengthField("calc-drawerBackLengthDeductionMm", "اختلاف پشت کشو با طول زمینی", activeSettings.drawersAndHardware.drawerBackLengthDeductionMm, (v) =>
              commitPatch({ drawersAndHardware: { drawerBackLengthDeductionMm: v } }),
            )}
            {renderLengthField("calc-drawerFrontToBoxHeightDiffMm", "اختلاف ارتفاع درب کشو و بدنه کشو", activeSettings.drawersAndHardware.drawerFrontToBoxHeightDiffMm, (v) =>
              commitPatch({ drawersAndHardware: { drawerFrontToBoxHeightDiffMm: v } }),
            )}
            {renderLengthField("calc-drawerBottomThicknessMm", "ضخامت کف کشو", activeSettings.drawersAndHardware.drawerBottomThicknessMm, (v) =>
              commitPatch({ drawersAndHardware: { drawerBottomThicknessMm: v } }),
            )}
            {renderLengthField("calc-drawerBottomClearanceMm", "فاصله کف کشو از پایین بدنه", activeSettings.drawersAndHardware.drawerBottomClearanceMm, (v) =>
              commitPatch({ drawersAndHardware: { drawerBottomClearanceMm: v } }),
            )}
            {renderLengthField("calc-hingeCupDiameterMm", "قطر کاسه گازور لولا", activeSettings.drawersAndHardware.hingeCupDiameterMm, (v) =>
              commitPatch({ drawersAndHardware: { hingeCupDiameterMm: v } }),
            )}
            {renderLengthField("calc-hingeCupDepthMm", "عمق کاسه گازور لولا", activeSettings.drawersAndHardware.hingeCupDepthMm, (v) =>
              commitPatch({ drawersAndHardware: { hingeCupDepthMm: v } }),
            )}
            {renderLengthField("calc-hingeEdgeOffsetMm", "فاصله مرکز گازور از لبه درب", activeSettings.drawersAndHardware.hingeEdgeOffsetMm, (v) =>
              commitPatch({ drawersAndHardware: { hingeEdgeOffsetMm: v } }),
            )}
            {renderLengthField("calc-hingeTopBottomOffsetMm", "فاصله لولا از بالا و پایین درب", activeSettings.drawersAndHardware.hingeTopBottomOffsetMm, (v) =>
              commitPatch({ drawersAndHardware: { hingeTopBottomOffsetMm: v } }),
            )}
            {renderLengthField("calc-minRemainingWebMm", "حداقل گوشت ایمن بین ابزار و گازور", activeSettings.drawersAndHardware.minRemainingWebMm, (v) =>
              commitPatch({ drawersAndHardware: { minRemainingWebMm: v } }),
            )}
          </div>
        </div>
      )}

      {activeCat === "edgeAndCutting" && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {renderCheckbox("calc-deductEdgeBandFromCut", "ضخامت نوار از ابعاد برش کسر شود", activeSettings.edgeAndCutting.deductEdgeBandFromCut, (checked) =>
              commitPatch({ edgeAndCutting: { deductEdgeBandFromCut: checked } }),
            )}
            <label className="flex items-center justify-between gap-2 rounded border border-[#3a3d45] bg-[#1c1e22] px-2.5 py-1.5">
              <span className="text-[11px] text-[#e5e7eb]">قانون رگه چوب در چیدمان ورق</span>
              <select
                data-testid="calc-grainPolicy"
                value={activeSettings.edgeAndCutting.grainPolicy}
                onChange={(e) =>
                  commitPatch({
                    edgeAndCutting: {
                      grainPolicy: e.target.value as CabinetCalcSettings["edgeAndCutting"]["grainPolicy"],
                    },
                  })
                }
                className="h-7 rounded border border-[#454a54] bg-[#24262b] px-2 text-[11px] text-white"
              >
                <option value="RESPECT_PART">طبق تنظیم هر قطعه</option>
                <option value="LOCK_VERTICAL_FACADES">قفل رگه عمودی روی تمام نماها</option>
                <option value="FREE_ALL">چرخش آزاد تمام قطعات</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {renderLengthField("calc-carcassEdgeBandMm", "ضخامت نوار بدنه و پی‌وی‌سی", activeSettings.edgeAndCutting.carcassEdgeBandMm, (v) =>
              commitPatch({ edgeAndCutting: { carcassEdgeBandMm: v } }),
            )}
            {renderLengthField("calc-doorEdgeBandMm", "ضخامت نوار درب و نما", activeSettings.edgeAndCutting.doorEdgeBandMm, (v) =>
              commitPatch({ edgeAndCutting: { doorEdgeBandMm: v } }),
            )}
            {renderLengthField("calc-edgeBandOverhangPerSideMm", "اورهنگ دستگاه نوار (هر طرف)", activeSettings.edgeAndCutting.edgeBandOverhangPerSideMm, (v) =>
              commitPatch({ edgeAndCutting: { edgeBandOverhangPerSideMm: v } }),
            )}
            {renderLengthField("calc-deductEdgeBandMinMm", "حداقل ضخامت نوار برای کسر از برش", activeSettings.edgeAndCutting.deductEdgeBandMinMm, (v) =>
              commitPatch({ edgeAndCutting: { deductEdgeBandMinMm: v } }),
            )}
            {renderLengthField("calc-minEdgeBandableDimMm", "حداقل بعد قطعه قابل نوارکاری", activeSettings.edgeAndCutting.minEdgeBandableDimMm, (v) =>
              commitPatch({ edgeAndCutting: { minEdgeBandableDimMm: v } }),
            )}
            {renderLengthField("calc-sheetTrimPerSideMm", "تریم دور ورق (هر طرف)", activeSettings.edgeAndCutting.sheetTrimPerSideMm, (v) =>
              commitPatch({ edgeAndCutting: { sheetTrimPerSideMm: v } }),
            )}
            {renderLengthField("calc-sawKerfMm", "ضخامت تیغ اره پنل‌بر", activeSettings.edgeAndCutting.sawKerfMm, (v) =>
              commitPatch({ edgeAndCutting: { sawKerfMm: v } }),
            )}
            {renderScalarField("calc-sheetWastePercent", "درصد پرت پیش‌فرض ورق", activeSettings.edgeAndCutting.sheetWastePercent, "%", (v) =>
              commitPatch({ edgeAndCutting: { sheetWastePercent: v } }),
              { max: 60 },
            )}
            {renderScalarField("calc-edgeBandWastePercent", "درصد پرت اضافه نوار", activeSettings.edgeAndCutting.edgeBandWastePercent, "%", (v) =>
              commitPatch({ edgeAndCutting: { edgeBandWastePercent: v } }),
              { max: 60 },
            )}
          </div>
        </div>
      )}

      {activeCat === "accessoriesAndLighting" && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {renderCheckbox(
              "calc-calculateWallFitting",
              "برای یونیت‌های دیواری فیتینگ محاسبه شود",
              activeSettings.accessoriesAndLighting.calculateWallFitting,
              (checked) => commitPatch({ accessoriesAndLighting: { calculateWallFitting: checked } }),
            )}
            {renderCheckbox(
              "calc-addUnderLightToWallFacade",
              "پهنای زیرچراغ به نمای دیواری‌ها اضافه شود",
              activeSettings.accessoriesAndLighting.addUnderLightToWallFacade,
              (checked) => commitPatch({ accessoriesAndLighting: { addUnderLightToWallFacade: checked } }),
            )}
            <div className="flex items-center justify-between gap-2 rounded border border-[#3a3d45] bg-[#1c1e22] px-2.5 py-2">
              <span className="text-[11px] text-[#e5e7eb]">متریال پیش‌فرض سینک</span>
              <div className="flex items-center gap-3 text-[11px]">
                <label className="inline-flex cursor-pointer items-center gap-1">
                  <input
                    type="radio"
                    name="calc-sink-mat"
                    data-testid="calc-sink-PVC"
                    checked={activeSettings.accessoriesAndLighting.sinkDefaultMaterial === "PVC"}
                    onChange={() =>
                      commitPatch({ accessoriesAndLighting: { sinkDefaultMaterial: "PVC" } })
                    }
                    className="accent-[#10b981]"
                  />
                  <span>PVC</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1">
                  <input
                    type="radio"
                    name="calc-sink-mat"
                    data-testid="calc-sink-MDF"
                    checked={activeSettings.accessoriesAndLighting.sinkDefaultMaterial === "MDF"}
                    onChange={() =>
                      commitPatch({ accessoriesAndLighting: { sinkDefaultMaterial: "MDF" } })
                    }
                    className="accent-[#10b981]"
                  />
                  <span>MDF</span>
                </label>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {renderLengthField("calc-underLightValanceWidthMm", "پهنای زیرچراغ", activeSettings.accessoriesAndLighting.underLightValanceWidthMm, (v) =>
              commitPatch({ accessoriesAndLighting: { underLightValanceWidthMm: v } }),
            )}
            {renderLengthField("calc-fittingWidthMm", "پهنای فیتینگ", activeSettings.accessoriesAndLighting.fittingWidthMm, (v) =>
              commitPatch({ accessoriesAndLighting: { fittingWidthMm: v } }),
            )}
            {renderScalarField("calc-sinkAluminumRailCount", "تعداد قید زیرسینک", activeSettings.accessoriesAndLighting.sinkAluminumRailCount, "عدد", (v) =>
              commitPatch({ accessoriesAndLighting: { sinkAluminumRailCount: Math.round(v) } }),
              { max: 6, integer: true },
            )}
            {renderLengthField("calc-ledChannelWidthMm", "عرض شیار لاینر LED", activeSettings.accessoriesAndLighting.ledChannelWidthMm, (v) =>
              commitPatch({ accessoriesAndLighting: { ledChannelWidthMm: v } }),
            )}
            {renderLengthField("calc-ledChannelDepthMm", "عمق شیار لاینر LED", activeSettings.accessoriesAndLighting.ledChannelDepthMm, (v) =>
              commitPatch({ accessoriesAndLighting: { ledChannelDepthMm: v } }),
            )}
            {renderLengthField("calc-ledChannelOffsetMm", "فاصله لاینر LED از لبه", activeSettings.accessoriesAndLighting.ledChannelOffsetMm, (v) =>
              commitPatch({ accessoriesAndLighting: { ledChannelOffsetMm: v } }),
            )}
            {renderLengthField("calc-defaultCrownHeightMm", "ارتفاع پیش‌فرض تاج", activeSettings.accessoriesAndLighting.defaultCrownHeightMm, (v) =>
              commitPatch({ accessoriesAndLighting: { defaultCrownHeightMm: v } }),
            )}
          </div>
        </div>
      )}

      {/* Live Parametric Preview Strip */}
      <div
        data-testid="calc-live-preview"
        className="space-y-1.5 rounded border border-[#0f766e]/50 bg-[#0f766e]/10 p-2.5"
      >
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#5eead4]">
          <Calculator className="size-3.5" />
          <span>پیش‌نمایش زنده اثر فرمول‌ها (با تغییر هر عدد بالا فوراً آپدیت می‌شود):</span>
        </div>
        <div className="grid grid-cols-1 gap-1.5 text-[10.5px] text-[#e5e7eb] sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded bg-[#1c1e22]/90 px-2 py-1.5">
            <div className="font-semibold text-[#38bdf8]">یونیت زمینی ۸۰</div>
            <div>
              درب (برش):{" "}
              <span dir="ltr" className="font-mono text-[#fbbf24]">
                {fmtDim(
                  livePreview.base.parts.find((p) => p.partKey === "door-fronts")?.cutWidthMm ?? 0,
                  livePreview.base.parts.find((p) => p.partKey === "door-fronts")?.cutHeightMm ?? 0,
                )}
              </span>
            </div>
            <div>
              نوارکل:{" "}
              <span className="font-mono text-emerald-300">
                {formatNumberFa(livePreview.base.totals.totalEdgeBandMeters)} متر
              </span>
            </div>
          </div>

          <div className="rounded bg-[#1c1e22]/90 px-2 py-1.5">
            <div className="font-semibold text-[#38bdf8]">یونیت دیواری ۸۰</div>
            <div>
              درب:{" "}
              <span dir="ltr" className="font-mono text-[#fbbf24]">
                {fmtDim(
                  livePreview.wall.parts.find((p) => p.partKey === "door-fronts")?.widthMm ?? 0,
                  livePreview.wall.parts.find((p) => p.partKey === "door-fronts")?.heightMm ?? 0,
                )}
              </span>
            </div>
            <div>
              فیتینگ:{" "}
              <span className="font-mono text-emerald-300">
                {livePreview.wall.parts.some((p) => p.partKey === "wall-fitting") ? "محاسبه می‌شود" : "غیرفعال"}
              </span>
            </div>
          </div>

          <div className="rounded bg-[#1c1e22]/90 px-2 py-1.5">
            <div className="font-semibold text-[#38bdf8]">کشودار ۶۰ (۳ کشو)</div>
            <div>
              بدنه کشو:{" "}
              <span dir="ltr" className="font-mono text-[#fbbf24]">
                {fmtDim(
                  livePreview.drawer.parts.find((p) => p.partKey === "drawer-sides")?.widthMm ?? 0,
                  livePreview.drawer.parts.find((p) => p.partKey === "drawer-sides")?.heightMm ?? 0,
                )}
              </span>
            </div>
            <div>
              مساحت + پرت:{" "}
              <span className="font-mono text-emerald-300">
                {formatNumberFa(livePreview.drawer.totals.sheetAreaWithWasteSqm)} م²
              </span>
            </div>
          </div>

          <div className="rounded bg-[#1c1e22]/90 px-2 py-1.5">
            <div className="font-semibold text-[#38bdf8]">زیرسینک ۹۰</div>
            <div>
              متریال بدنه:{" "}
              <span className="font-mono text-[#fbbf24]">
                {livePreview.sink.totals.effectiveSinkMaterial}
              </span>
            </div>
            <div>
              اتصال بدنه:{" "}
              <span className="font-mono text-emerald-300">
                {livePreview.sink.totals.carcassJoineryMethod}
              </span>
            </div>
          </div>
        </div>
      </div>

      {statusMessage && (
        <div
          data-testid="calc-status-banner"
          className={cn(
            "rounded border px-3 py-1.5 text-[11px]",
            statusMessage.ok
              ? "border-emerald-500/40 bg-emerald-950/40 text-emerald-200"
              : "border-rose-500/40 bg-rose-950/40 text-rose-200",
          )}
        >
          {statusMessage.text}
        </div>
      )}

      {/* Footer Actions: Load / Export / Defaults / Save */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#3a3d45] pt-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            data-testid="calc-import-file-input"
            onChange={(e) => void handleImportFile(e)}
            className="hidden"
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="calc-import-btn"
            onClick={() => fileInputRef.current?.click()}
            className="h-8 gap-1.5 border-[#454a54] bg-[#24262b] text-xs text-white hover:bg-[#2f3239]"
          >
            <Upload className="size-3.5" />
            <span>بارگذاری فایل تنظیمات</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="calc-export-btn"
            onClick={handleExportJson}
            className="h-8 gap-1.5 border-[#454a54] bg-[#24262b] text-xs text-white hover:bg-[#2f3239]"
          >
            <Download className="size-3.5" />
            <span>ذخیره فایل تنظیمات</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="calc-reset-defaults-btn"
            onClick={handleResetDefaults}
            className="h-8 gap-1.5 border-[#454a54] bg-[#24262b] text-xs text-[#e5e7eb] hover:bg-[#2f3239]"
          >
            <RotateCcw className="size-3.5" />
            <span>تنظیمات پیش‌فرض</span>
          </Button>
        </div>

        <Button
          type="button"
          size="sm"
          disabled={busy || (scope === "workshop" && !canSaveWorkshop)}
          data-testid="calc-save-btn"
          onClick={() => void handleSave()}
          className="h-8 gap-1.5 bg-[#0f766e] px-4 text-xs font-semibold text-white hover:bg-[#0d9488]"
        >
          <Save className="size-3.5" />
          <span>{busy ? "در حال ذخیره..." : "ذخیره"}</span>
        </Button>
      </div>
    </div>
  );
}
