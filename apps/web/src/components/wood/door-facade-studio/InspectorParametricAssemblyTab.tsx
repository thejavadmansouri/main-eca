"use client";

import * as React from "react";
import {
  buildParametricFurnitureAssembly,
  type FurnitureSideWallConfig,
  type LinerLocation,
  type ParametricAssemblySpec,
  type ParametricFurnitureConfig,
  type StudioCompositeProjectSpec,
  resolvePartOverrideConflict,
  solveParametricAssembly,
} from "@warehouse-os/wood-engine";
import { AlertTriangle, BookmarkPlus, Equal, Plus, RotateCcw, Sparkles, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { CAD_THEME } from "./cad-theme";
import { MaterialPicker } from "./MaterialPicker";
import { StudioNumberInput } from "./StudioNumberInput";
import { StudioTemplatePickerDialog } from "./StudioTemplatePickerDialog";
import { useStudioStore } from "./studio-store";
import { stripSceneDisplayState } from "./scene-visibility";

const OVERRIDE_FIELD_LABELS_FA: Record<string, string> = {
  widthMm: "عرض",
  heightMm: "ارتفاع",
  thicknessMm: "ضخامت",
  depthMm: "عمق",
  xMm: "موقعیت X",
  yMm: "موقعیت Y",
  zMm: "موقعیت Z",
  materialId: "متریال",
  finish: "روکش / رنگ",
};

const LINER_LOCATIONS: readonly { key: LinerLocation; labelFa: string }[] = [
  { key: "UNDER_ARCH", labelFa: "زیر قوس" },
  { key: "FASCIA", labelFa: "فاشیا / تاج" },
  { key: "LEFT_SIDE", labelFa: "دیواره چپ" },
  { key: "RIGHT_SIDE", labelFa: "دیواره راست" },
  { key: "UNDER_SHELF", labelFa: "زیر طبقه" },
  { key: "PLINTH", labelFa: "پاخور" },
];

function extractFurnitureConfig(asm: ParametricAssemblySpec): ParametricFurnitureConfig {
  const metaCfg = asm.furnitureConfig as Partial<ParametricFurnitureConfig> | undefined;
  const subKind =
    metaCfg?.subKind ??
    (asm.assemblyKind === "ISLAND"
      ? "ISLAND"
      : asm.assemblyKind === "DECOR"
        ? "DECOR"
        : "COFFEE_BAR");
  const fallback: ParametricFurnitureConfig = {
    subKind,
    partName: asm.partName ?? "مجموعه پارامتریک",
    totalLengthMm: asm.overallDimsMm.lengthMm,
    totalDepthMm: asm.overallDimsMm.depthMm,
    totalHeightMm: asm.overallDimsMm.heightMm,
    plinthHeightMm: subKind === "ISLAND" ? 100 : 0,
    lowerHeightMm: Math.min(800, Math.max(200, asm.overallDimsMm.heightMm * 0.45)),
    countertop: {
      enabled: subKind === "ISLAND",
      thicknessMm: 36,
      overhangLeftMm: 0,
      overhangRightMm: 0,
      overhangFrontMm: 0,
      overhangBackMm: 0,
      cornerRadiusMm: 0,
      cutouts: [],
    },
    leftWall: {
      kind: "SINGLE_LAYER",
      thicknessMm: asm.thicknesses?.leftWallThicknessMm ?? 18,
      curveMethod: "5+3",
      exteriorVisible: true,
      waterfall: false,
    },
    rightWall: {
      kind: "SINGLE_LAYER",
      thicknessMm: asm.thicknesses?.rightWallThicknessMm ?? 18,
      curveMethod: "5+3",
      exteriorVisible: true,
      waterfall: false,
    },
    topStyle: {
      kind: "RECTANGLE",
      thicknessMm: asm.thicknesses?.topPanelThicknessMm ?? 18,
      fasciaHeightMm: 180,
    },
    back: {
      mode: asm.backPanel?.mode === "OVERLAY" ? "FULL_OVERLAY" : (asm.backPanel?.mode ?? "INSET"),
      thicknessMm: asm.backPanel?.thicknessMm ?? 18,
      grooveEngagementMm: asm.backPanel?.grooveEngagementMm ?? 6,
      setbackFromRearMm: asm.backPanel?.setbackFromRearMm ?? 18,
      exteriorVisible: false,
      doubleSided: false,
    },
    lowerForm: subKind === "DECOR" ? "FLOOR_TO_TOP_DECOR" : "DOOR_BASE",
    zones: [],
    shelves: [],
    dividers: [],
    stemwareRacks: [],
    linerLocations: [],
    customParts: [],
  };
  if (metaCfg && typeof metaCfg === "object" && typeof metaCfg.totalLengthMm === "number") {
    return {
      ...fallback,
      ...metaCfg,
      topStyle: { ...fallback.topStyle, ...(metaCfg.topStyle ?? {}) },
      back: { ...fallback.back, ...(metaCfg.back ?? {}) },
      leftWall: { ...fallback.leftWall, ...(metaCfg.leftWall ?? {}) },
      rightWall: { ...fallback.rightWall, ...(metaCfg.rightWall ?? {}) },
      countertop: {
        ...(metaCfg.countertop ?? {}),
        enabled: metaCfg.countertop?.enabled ?? (subKind === "ISLAND"),
        thicknessMm: metaCfg.countertop?.thicknessMm ?? 36,
        overhangLeftMm: metaCfg.countertop?.overhangLeftMm ?? 0,
        overhangRightMm: metaCfg.countertop?.overhangRightMm ?? 0,
        overhangFrontMm: metaCfg.countertop?.overhangFrontMm ?? 0,
        overhangBackMm: metaCfg.countertop?.overhangBackMm ?? 0,
        cornerRadiusMm: metaCfg.countertop?.cornerRadiusMm ?? 0,
        cutouts: metaCfg.countertop?.cutouts ?? [],
      },
      zones: metaCfg.zones ?? [],
      shelves: metaCfg.shelves ?? [],
      dividers: metaCfg.dividers ?? [],
      stemwareRacks: metaCfg.stemwareRacks ?? [],
      linerLocations: metaCfg.linerLocations ?? [],
      customParts: metaCfg.customParts ?? [],
    };
  }
  return fallback;
}

const groupNames = ["ابعاد کلی","دیواره‌ها","سقف و کف","صفحه و پاخور","تقسیم‌بندی","طبقات و جداکننده‌ها","جاگیلاسی و نور","تاج و پروفیل","قطعات سفارشی"];

export function InspectorParametricAssemblyTab({ subItemId }: { subItemId?: string } = {}): React.JSX.Element {
  const draft = useStudioStore((s) => s.draft);
  const activeRowId = useStudioStore((s) => s.activeRowId);
  const displayUnit = useStudioStore((s) => s.displayUnit);
  const updateParametricAssembly = useStudioStore((s) => s.updateParametricAssembly);
  const applyTemplateSnapshot = useStudioStore((s) => s.applyTemplateSnapshot);
  const updateChild = useStudioStore((s) => s.updateCompositeSubItemSpec);
  const groups = React.useRef<(HTMLDivElement | null)[]>([]);
  const [templateSaveOpen, setTemplateSaveOpen] = React.useState(false);

  const parentRow = React.useMemo(
    () => draft.rows.find((r) => r.studioRowId === activeRowId) ?? draft.rows[0],
    [draft.rows, activeRowId],
  );

  const nested = subItemId && parentRow?.kind === "COMPOSITE_PROJECT"
    ? (parentRow.spec as unknown as StudioCompositeProjectSpec).subItems.find(s => s.subItemId === subItemId)
    : undefined;
  const activeRow = subItemId
    ? (nested?.kind === "PARAMETRIC_ASSEMBLY" && parentRow ? { ...parentRow, kind: nested.kind, spec: nested.spec } : undefined)
    : parentRow;
  if (!activeRow || activeRow.kind !== "PARAMETRIC_ASSEMBLY") {
    return (
      <div
        dir="rtl"
        data-testid="inspector-parametric-empty"
        className="space-y-2 rounded border border-[#3a3d45] bg-[#1c1e22] p-3 text-xs text-[#c4c9d4]"
      >
        <div className="flex items-center gap-1.5 font-bold text-white">
          <Sparkles className="size-4 text-[#2dd4bf]" />
          <span>سازنده زنده کافی‌بار، دکور و جزیره</span>
        </div>
        <p className="text-[11px] text-[#9ca3af]">
          یک ردیف ساختار پارامتریک (یا کافی‌بار / جزیره / دکور از نمونه‌های KS10–KS14) را انتخاب کنید تا هر ۱۲ جزء زنده آن در این بخش قابل ویرایش باشد.
        </p>
      </div>
    );
  }

  const asm = activeRow.spec as unknown as ParametricAssemblySpec;
  const cfg = extractFurnitureConfig(asm);
  const solved = solveParametricAssembly(asm, {
    projectSettings: draft.projectSettings,
    defaultThicknessMm: draft.projectDefaults.thicknessMm,
  });

  const updateAssembly = (change: (current: ParametricAssemblySpec) => ParametricAssemblySpec) => {
    if (!subItemId) return updateParametricAssembly(activeRow.studioRowId, change);
    updateChild(activeRow.studioRowId, subItemId, sub => ({
      ...sub,
      spec: change(sub.spec as unknown as ParametricAssemblySpec) as unknown as Record<string, unknown>,
    }));
  };
  const applyFurniturePatch = (patch: Partial<ParametricFurnitureConfig>) => {
    updateAssembly((currentAsm) => {
      const baseCfg = extractFurnitureConfig(currentAsm);
      const nextCfg: ParametricFurnitureConfig = {
        ...baseCfg,
        ...patch,
      };
      const built = buildParametricFurnitureAssembly(nextCfg, currentAsm, draft.workshopStandards?.cabinetCalc);
      return {
        ...built.spec,
        furnitureConfig: nextCfg as unknown as Record<string, unknown>,
      };
    });
  };

  return (
    <div dir="rtl" data-testid="inspector-parametric-builder" className="space-y-3 text-xs text-[#f3f4f6]">
      <div className="flex items-center justify-between gap-2 rounded border border-[#3a3d45] bg-[#1c1e22] px-2.5 py-1.5">
        <span className="font-semibold text-[#7dd3fc]">
          سازنده ۱۲ جزئی پارامتریک ({displayUnit})
        </span>
        {!subItemId && <button
          type="button"
          data-testid="parametric-save-template-btn"
          onClick={() => setTemplateSaveOpen(true)}
          className="inline-flex items-center gap-1 rounded border border-[#2dd4bf]/50 bg-[#0f766e]/25 px-2 py-0.5 text-[10.5px] font-medium text-[#5eead4] hover:bg-[#0f766e]/40"
        >
          <BookmarkPlus className="size-3" />
          <span>ذخیره به‌عنوان الگو</span>
        </button>}
      </div>

      <div className="flex items-center gap-1.5">
        <select aria-label="رفتن به بخش مونتاژ" value="" className="h-8 min-w-0 flex-1 rounded border border-slate-600 bg-[#20232a] px-2 text-[11px]"
          onChange={event => {
            const target = groups.current[Number(event.target.value)];
            target?.scrollIntoView?.({ block: "start" });
            target?.querySelector<HTMLElement>("input,select,button")?.focus({ preventScroll: true });
          }}>
          <option value="" disabled>رفتن به بخش…</option>
          {groupNames.map((name, index) => <option key={name} value={index}>{name}</option>)}
        </select>
        <button type="button" className="h-8 rounded bg-teal-700 px-2 text-[11px] text-white hover:bg-teal-600"
          onClick={() => {
            const target = groups.current[8];
            target?.scrollIntoView?.({ block: "start" });
            target?.querySelector("button")?.focus({ preventScroll: true });
          }}>قطعات سفارشی</button>
      </div>

      {/* Per-part Override Conflicts (`T20`) */}
      {solved.overrideConflicts.length > 0 && (
        <div
          data-testid="parametric-override-conflicts"
          className="space-y-1.5 rounded border border-amber-500/50 bg-amber-950/40 p-2.5 text-amber-200"
        >
          <div className="flex items-center gap-1 font-bold">
            <AlertTriangle className="size-4 text-amber-400" />
            <span>تعارض تغییر دستی قطعه با ابعاد مجموعه</span>
          </div>
          {solved.overrideConflicts.map((c) => c.field === "part" ? (
            <div key={c.conflictId}>
              قطعه {c.partLabel ?? c.partId} حذف شده و تغییرات یا وابستگی داشته است. برای بازیابی از تاریخچه استفاده کنید.
              <button type="button" className="rounded border px-2 py-1"
                onClick={() => updateAssembly(current => resolvePartOverrideConflict(current, c.conflictId, "remove"))}>
                تأیید حذف و قطع وابستگی‌ها
              </button>
            </div>
          ) : (
            <div key={`${c.partId}-${c.field}`} className="space-y-1 border-t border-amber-500/30 pt-1 text-[11px]">
              <div>
                قطعه {c.partLabel ?? "قطعه"} ({OVERRIDE_FIELD_LABELS_FA[c.field] ?? "ویژگی"}): تغییر دستی با ابعاد جدید مجموعه هم‌خوانی ندارد.
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => updateAssembly(current => resolvePartOverrideConflict(current, c.conflictId, "keep_detached"))}
                  className="rounded border border-amber-400/50 px-2 py-0.5 text-[10px]"
                >
                  نگه‌داشتن دستی
                </button>
                <button
                  type="button"
                  onClick={() => updateAssembly(current => resolvePartOverrideConflict(current, c.conflictId, "revert_to_default"))}
                  className="inline-flex items-center gap-1 rounded bg-amber-600 px-2 py-0.5 text-[10px] text-white"
                >
                  <RotateCcw className="size-2.5" /> بازگشت به پارامتریک
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 1. Envelope & SubKind */}
      <div ref={el => { groups.current[0] = el; }} className="space-y-2 rounded border border-[#3a3d45] bg-[#1c1e22] p-2.5">
        <div className="font-bold text-white">۱. نوع سازه و ابعاد کلی</div>
        <select
          data-testid="parametric-subkind-select"
          value={cfg.subKind}
          onChange={(e) =>
            applyFurniturePatch({
              subKind: e.target.value as ParametricFurnitureConfig["subKind"],
              ...(e.target.value === "ISLAND"
                ? {
                    plinthHeightMm: cfg.plinthHeightMm || 100,
                    countertop: {
                      ...(cfg.countertop ?? {}),
                      enabled: true,
                      thicknessMm: cfg.countertop?.thicknessMm ?? 36,
                      overhangLeftMm: cfg.countertop?.overhangLeftMm ?? 50,
                      overhangRightMm: cfg.countertop?.overhangRightMm ?? 50,
                      overhangFrontMm: cfg.countertop?.overhangFrontMm ?? 30,
                      overhangBackMm: cfg.countertop?.overhangBackMm ?? 270,
                      cornerRadiusMm: cfg.countertop?.cornerRadiusMm ?? 0,
                      cutouts: cfg.countertop?.cutouts ?? [],
                    },
                  }
                : {}),
            })
          }
          className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-2 text-xs text-white"
        >
          <option value="COFFEE_BAR">کافی‌بار / مینی‌بار</option>
          <option value="DECOR">دکور و شلف‌بندی</option>
          <option value="ISLAND">جزیره آشپزخانه</option>
        </select>

        <div className="grid grid-cols-3 gap-1.5">
          <label className="space-y-0.5">
            <span className="text-[10px] text-[#c4c9d4]">طول ({displayUnit})</span>
            <StudioNumberInput
              variant="raw"
              displayUnit={displayUnit}
              minExclusive={0}
              data-testid="parametric-total-length"
              value={cfg.totalLengthMm}
              onCommit={(v) => applyFurniturePatch({ totalLengthMm: v })}
              className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 font-mono text-xs text-white"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-[#c4c9d4]">عمق ({displayUnit})</span>
            <StudioNumberInput
              variant="raw"
              displayUnit={displayUnit}
              minExclusive={0}
              data-testid="parametric-total-depth"
              value={cfg.totalDepthMm}
              onCommit={(v) => applyFurniturePatch({ totalDepthMm: v })}
              className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 font-mono text-xs text-white"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-[#c4c9d4]">ارتفاع ({displayUnit})</span>
            <StudioNumberInput
              variant="raw"
              displayUnit={displayUnit}
              minExclusive={0}
              data-testid="parametric-total-height"
              value={cfg.totalHeightMm}
              onCommit={(v) => applyFurniturePatch({ totalHeightMm: v })}
              className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 font-mono text-xs text-white"
            />
          </label>
        </div>
      </div>

      {/* 2 & 3. Left & Right Side Walls (Waterfall / Volumetric Column / Single Layer) */}
      <div ref={el => { groups.current[1] = el; }} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {(
          [
            ["leftWall", "۲. دیواره چپ"],
            ["rightWall", "۳. دیواره راست"],
          ] as const
        ).map(([wallKey, titleFa]) => {
          const w: FurnitureSideWallConfig = cfg[wallKey];
          return (
            <div key={wallKey} className="space-y-1.5 rounded border border-[#3a3d45] bg-[#1c1e22] p-2">
              <div className="font-semibold text-white">{titleFa}</div>
              <select
                aria-label={`نوع ${titleFa}`}
                data-testid={`parametric-${wallKey}-kind`}
                value={w.kind}
                onChange={(e) =>
                  applyFurniturePatch({
                    [wallKey]: { ...w, kind: e.target.value as FurnitureSideWallConfig["kind"] },
                  })
                }
                className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-1 text-[10.5px] text-white"
              >
                <option value="SINGLE_LAYER">پنل تکی</option>
                <option value="VOLUMETRIC_COLUMN">ستون حجمی</option>
                <option value="CURVED">منحنی</option>
                <option value="NONE">بدون دیواره</option>
              </select>
              {w.kind !== "NONE" && (
                <>
                  <div className="grid grid-cols-2 gap-1">
                    <label className="space-y-0.5">
                      <span className="text-[9.5px] text-[#9ca3af]">ضخامت ({displayUnit})</span>
                      <StudioNumberInput
                        variant="raw"
                        displayUnit={displayUnit}
                        minExclusive={0}
                        data-testid={`parametric-${wallKey}-thickness`}
                        value={w.thicknessMm ?? 18}
                        onCommit={(mm) =>
                          applyFurniturePatch({ [wallKey]: { ...w, thicknessMm: mm } })
                        }
                        className="h-6 w-full rounded border border-[#454a54] bg-[#24262b] px-1 font-mono text-[10.5px] text-white"
                      />
                    </label>
                    {w.kind === "CURVED" && (
                      <>
                        <label className="space-y-0.5">
                          <span className="text-[9.5px] text-[#9ca3af]">شعاع ({displayUnit})</span>
                          <StudioNumberInput
                            variant="raw"
                            displayUnit={displayUnit}
                            minExclusive={0}
                            data-testid={`parametric-${wallKey}-radius`}
                            value={w.radiusMm ?? 150}
                            onCommit={(mm) =>
                              applyFurniturePatch({ [wallKey]: { ...w, radiusMm: mm } })
                            }
                            className="h-6 w-full rounded border border-[#454a54] bg-[#24262b] px-1 font-mono text-[10.5px] text-white"
                          />
                        </label>
                        <label className="col-span-2 space-y-0.5">
                          <span className="text-[9.5px] text-[#9ca3af]">روش ساخت قوس</span>
                          <select
                            data-testid={`parametric-${wallKey}-curvemethod`}
                            value={w.curveMethod ?? "5+3"}
                            onChange={(e) =>
                              applyFurniturePatch({
                                [wallKey]: {
                                  ...w,
                                  curveMethod: e.target.value as FurnitureSideWallConfig["curveMethod"],
                                },
                              })
                            }
                            className="h-6 w-full rounded border border-[#454a54] bg-[#24262b] px-1 text-[10px] text-white"
                          >
                            <option value="5+3">پوسته ۵+۳</option>
                            <option value="3+3+3">سه لایه ۳+۳+۳</option>
                            <option value="Kerf 16+3">کرف ۱۶+۳ شیاردار</option>
                          </select>
                        </label>
                      </>
                    )}
                    {w.kind === "VOLUMETRIC_COLUMN" && (
                      <label className="space-y-0.5">
                        <span className="text-[9.5px] text-[#9ca3af]">عرض ستون ({displayUnit})</span>
                        <StudioNumberInput
                          variant="raw"
                          displayUnit={displayUnit}
                          minExclusive={0}
                          data-testid={`parametric-${wallKey}-columnwidth`}
                          value={w.columnWidthMm ?? (w.thicknessMm ?? 18) * 4}
                          onCommit={(mm) =>
                            applyFurniturePatch({ [wallKey]: { ...w, columnWidthMm: mm } })
                          }
                          className="h-6 w-full rounded border border-[#454a54] bg-[#24262b] px-1 font-mono text-[10.5px] text-white"
                        />
                      </label>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1 text-[10.5px] text-[#c4c9d4]">
                      <input
                        type="checkbox"
                        checked={w.waterfall}
                        onChange={(e) =>
                          applyFurniturePatch({
                            [wallKey]: { ...w, waterfall: e.target.checked },
                          })
                        }
                        className="accent-[#2dd4bf]"
                      />
                      <span>آبشاری</span>
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-1 text-[10.5px] text-[#c4c9d4]">
                      <input
                        type="checkbox"
                        data-testid={`parametric-${wallKey}-exterior`}
                        checked={w.exteriorVisible ?? true}
                        onChange={(e) =>
                          applyFurniturePatch({
                            [wallKey]: { ...w, exteriorVisible: e.target.checked },
                          })
                        }
                        className="accent-[#38bdf8]"
                      />
                      <span>دید بیرونی</span>
                    </label>
                    {w.kind === "CURVED" && (
                      <label className="inline-flex cursor-pointer items-center gap-1 text-[10.5px] text-[#c4c9d4]">
                        <input
                          type="checkbox"
                          checked={Boolean(w.fluted)}
                          onChange={(e) =>
                            applyFurniturePatch({
                              [wallKey]: { ...w, fluted: e.target.checked },
                            })
                          }
                          className="accent-[#2dd4bf]"
                        />
                        <span>شیار فلوت</span>
                      </label>
                    )}
                  </div>
                  <MaterialPicker
                    data-testid={`parametric-${wallKey}-material`}
                    label="متریال دیواره"
                    valueMaterialId={w.materialId}
                    valueMaterialType={w.materialType}
                    requiredThicknessMm={w.thicknessMm}
                    onChange={(mat) =>
                      applyFurniturePatch({
                        [wallKey]: {
                          ...w,
                          materialId: mat.id,
                          materialType: mat.nameFa,
                          thicknessMm: mat.nominalThicknessMm,
                        },
                      })
                    }
                  />
                </>
              )}
            </div>
          );
        })}
      </div>

      {/* 4 & 5. Top Style & Lower Form */}
      <div ref={el => { groups.current[2] = el; }} className="flex gap-4">
        <label><input type="checkbox" checked={cfg.includeTop !== false}
          onChange={e => applyFurniturePatch({ includeTop: e.target.checked })} /> سقف بدنه</label>
        <label><input type="checkbox" checked={cfg.includeBottom !== false}
          onChange={e => applyFurniturePatch({ includeBottom: e.target.checked })} /> کف بدنه</label>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="space-y-1.5 rounded border border-[#3a3d45] bg-[#1c1e22] p-2">
          <span className="font-semibold text-white">۴. فرم تاج / بالا</span>
          <select
            aria-label="فرم تاج بالا"
            data-testid="parametric-topstyle-kind"
            value={cfg.topStyle.kind}
            onChange={(e) =>
              applyFurniturePatch({
                topStyle: { ...cfg.topStyle, kind: e.target.value as typeof cfg.topStyle.kind },
              })
            }
            className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-1 text-[10.5px] text-white"
          >
            <option value="RECTANGLE">مستطیل تخت</option>
            <option value="ARCH">قوس / آرک</option>
            <option value="CHAMFERED">پخ‌دار</option>
            <option value="CUSTOM_PROFILE">پروفیل سفارشی</option>
          </select>
          <div className="grid grid-cols-2 gap-1">
            <label className="space-y-0.5">
              <span className="text-[9.5px] text-[#9ca3af]">ضخامت ({displayUnit})</span>
              <StudioNumberInput
                variant="raw"
                displayUnit={displayUnit}
                minExclusive={0}
                value={cfg.topStyle.thicknessMm ?? 18}
                onCommit={(mm) =>
                  applyFurniturePatch({ topStyle: { ...cfg.topStyle, thicknessMm: mm } })
                }
                className="h-6 w-full rounded border border-[#454a54] bg-[#24262b] px-1 font-mono text-[10.5px] text-white"
              />
            </label>
            <label className="space-y-0.5">
              <span className="text-[9.5px] text-[#9ca3af]">ارتفاع پیشانی ({displayUnit})</span>
              <StudioNumberInput
                variant="raw"
                displayUnit={displayUnit}
                minExclusive={0}
                value={cfg.topStyle.fasciaHeightMm ?? 180}
                onCommit={(mm) =>
                  applyFurniturePatch({ topStyle: { ...cfg.topStyle, fasciaHeightMm: mm } })
                }
                className="h-6 w-full rounded border border-[#454a54] bg-[#24262b] px-1 font-mono text-[10.5px] text-white"
              />
            </label>
            {cfg.topStyle.kind === "ARCH" && (
              <>
                <label className="space-y-0.5">
                  <span className="text-[9.5px] text-[#9ca3af]">دهانه قوس ({displayUnit})</span>
                  <StudioNumberInput
                    variant="raw"
                    displayUnit={displayUnit}
                    minExclusive={0}
                    data-testid="parametric-top-arch-chord"
                    value={cfg.topStyle.chordMm ?? Math.max(200, cfg.totalLengthMm - 36)}
                    onCommit={(mm) =>
                      applyFurniturePatch({ topStyle: { ...cfg.topStyle, chordMm: mm } })
                    }
                    className="h-6 w-full rounded border border-[#454a54] bg-[#24262b] px-1 font-mono text-[10.5px] text-white"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[9.5px] text-[#9ca3af]">خیز قوس ({displayUnit})</span>
                  <StudioNumberInput
                    variant="raw"
                    displayUnit={displayUnit}
                    minExclusive={0}
                    data-testid="parametric-top-arch-sagitta"
                    value={cfg.topStyle.sagittaMm ?? 120}
                    onCommit={(mm) =>
                      applyFurniturePatch({ topStyle: { ...cfg.topStyle, sagittaMm: mm } })
                    }
                    className="h-6 w-full rounded border border-[#454a54] bg-[#24262b] px-1 font-mono text-[10.5px] text-white"
                  />
                </label>
                <label className="col-span-2 space-y-0.5">
                  <span className="text-[9.5px] text-[#9ca3af]">شعاع مرجع قوس ({displayUnit})</span>
                  <StudioNumberInput
                    variant="raw"
                    displayUnit={displayUnit}
                    minExclusive={0}
                    data-testid="parametric-top-arch-radius"
                    value={cfg.topStyle.radiusMm ?? 300}
                    onCommit={(mm) =>
                      applyFurniturePatch({ topStyle: { ...cfg.topStyle, radiusMm: mm } })
                    }
                    className="h-6 w-full rounded border border-[#454a54] bg-[#24262b] px-1 font-mono text-[10.5px] text-white"
                  />
                </label>
              </>
            )}
            {cfg.topStyle.kind === "CHAMFERED" && (
              <>
                <label className="space-y-0.5">
                  <span className="text-[9.5px] text-[#9ca3af]">پخ X ({displayUnit})</span>
                  <StudioNumberInput
                    variant="raw"
                    displayUnit={displayUnit}
                    minExclusive={0}
                    data-testid="parametric-top-chamfer-dx"
                    value={cfg.topStyle.chamferDxMm ?? 40}
                    onCommit={(mm) =>
                      applyFurniturePatch({ topStyle: { ...cfg.topStyle, chamferDxMm: mm } })
                    }
                    className="h-6 w-full rounded border border-[#454a54] bg-[#24262b] px-1 font-mono text-[10.5px] text-white"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[9.5px] text-[#9ca3af]">پخ Y ({displayUnit})</span>
                  <StudioNumberInput
                    variant="raw"
                    displayUnit={displayUnit}
                    minExclusive={0}
                    data-testid="parametric-top-chamfer-dy"
                    value={cfg.topStyle.chamferDyMm ?? 40}
                    onCommit={(mm) =>
                      applyFurniturePatch({ topStyle: { ...cfg.topStyle, chamferDyMm: mm } })
                    }
                    className="h-6 w-full rounded border border-[#454a54] bg-[#24262b] px-1 font-mono text-[10.5px] text-white"
                  />
                </label>
              </>
            )}
          </div>
        </div>
        <div className="space-y-1.5 rounded border border-[#3a3d45] bg-[#1c1e22] p-2">
          <span className="font-semibold text-white">۵. فرم بخش پایین</span>
          <select
            aria-label="فرم بخش پایین"
            value={cfg.lowerForm}
            onChange={(e) =>
              applyFurniturePatch({ lowerForm: e.target.value as typeof cfg.lowerForm })
            }
            className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-1 text-[10.5px] text-white"
          >
            <option value="DOOR_BASE">کابینت درب‌دار</option>
            <option value="DRAWER_BASE">کابینت کشودار</option>
            <option value="ARCH">تاق قوسی</option>
            <option value="TABLE_DESK">میز / کانتر</option>
            <option value="FLOOR_TO_TOP_DECOR">دکور سرتاسری</option>
          </select>
          <label className="block space-y-0.5">
            <span className="text-[9.5px] text-[#9ca3af]">ارتفاع بخش پایین ({displayUnit})</span>
            <StudioNumberInput
              variant="raw"
              displayUnit={displayUnit}
              minExclusive={0}
              value={cfg.lowerHeightMm ?? 800}
              onCommit={(mm) => applyFurniturePatch({ lowerHeightMm: mm })}
              className="h-6 w-full rounded border border-[#454a54] bg-[#24262b] px-1 font-mono text-[10.5px] text-white"
            />
          </label>
        </div>
      </div>

      {/* Back Panel (6. پشتی & 9. دید بیرونی پشت) */}
      <div
        data-testid="parametric-back-panel-section"
        className="space-y-2 rounded border border-[#3a3d45] bg-[#1c1e22] p-2.5"
      >
        <div className="font-bold text-white">پشتی و دید بیرونی پشت</div>
        <div className="grid grid-cols-2 gap-1.5">
          <label className="space-y-0.5">
            <span className="text-[10px] text-[#c4c9d4]">حالت نصب پشتی</span>
            <select
              aria-label="حالت نصب پشتی سازه"
              data-testid="parametric-back-mode-select"
              value={cfg.back.mode}
              onChange={(e) =>
                applyFurniturePatch({
                  back: { ...cfg.back, mode: e.target.value as typeof cfg.back.mode },
                })
              }
              className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 text-[10.5px] text-white"
            >
              <option value="NONE">بدون پشتی</option>
              <option value="INSET">توکار بین دیواره‌ها</option>
              <option value="GROOVED">شیاردار / فاق</option>
              <option value="FULL_OVERLAY">روکش کامل پشت</option>
              <option value="DECORATIVE">پشتی دکوراتیو</option>
            </select>
          </label>
          {cfg.back.mode !== "NONE" && (
            <label className="space-y-0.5">
              <span className="text-[10px] text-[#c4c9d4]">ضخامت پشتی ({displayUnit})</span>
              <StudioNumberInput
                variant="raw"
                displayUnit={displayUnit}
                minExclusive={0}
                data-testid="parametric-back-thickness"
                value={cfg.back.thicknessMm ?? 8}
                onCommit={(mm) =>
                  applyFurniturePatch({ back: { ...cfg.back, thicknessMm: mm } })
                }
                className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 font-mono text-xs text-white"
              />
            </label>
          )}
        </div>
        {cfg.back.mode !== "NONE" && (
          <>
            <div className="grid grid-cols-2 gap-1.5">
              {cfg.back.mode === "GROOVED" && (
                <label className="space-y-0.5">
                  <span className="text-[9.5px] text-[#9ca3af]">عمق درگیری شیار ({displayUnit})</span>
                  <StudioNumberInput
                    variant="raw"
                    displayUnit={displayUnit}
                    min={0}
                    data-testid="parametric-back-groove-engagement"
                    value={cfg.back.grooveEngagementMm ?? 6}
                    onCommit={(mm) =>
                      applyFurniturePatch({ back: { ...cfg.back, grooveEngagementMm: mm } })
                    }
                    className="h-6 w-full rounded border border-[#454a54] bg-[#24262b] px-1 font-mono text-[10.5px] text-white"
                  />
                </label>
              )}
              <label className="space-y-0.5">
                <span className="text-[9.5px] text-[#9ca3af]">عقب‌نشینی از پشت ({displayUnit})</span>
                <StudioNumberInput
                  variant="raw"
                  displayUnit={displayUnit}
                  min={0}
                  data-testid="parametric-back-setback"
                  value={cfg.back.setbackFromRearMm ?? 18}
                  onCommit={(mm) =>
                    applyFurniturePatch({ back: { ...cfg.back, setbackFromRearMm: mm } })
                  }
                  className="h-6 w-full rounded border border-[#454a54] bg-[#24262b] px-1 font-mono text-[10.5px] text-white"
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-3 text-[10.5px] text-[#c4c9d4]">
              <label className="inline-flex cursor-pointer items-center gap-1">
                <input
                  type="checkbox"
                  data-testid="parametric-back-exterior-visible"
                  checked={cfg.back.exteriorVisible}
                  onChange={(e) =>
                    applyFurniturePatch({
                      back: { ...cfg.back, exteriorVisible: e.target.checked },
                    })
                  }
                  className="accent-[#2dd4bf]"
                />
                <span>دید بیرونی پشت (نمایان)</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1">
                <input
                  type="checkbox"
                  data-testid="parametric-back-double-sided"
                  checked={cfg.back.doubleSided}
                  onChange={(e) =>
                    applyFurniturePatch({
                      back: {
                        ...cfg.back,
                        doubleSided: e.target.checked,
                        ...(e.target.checked ? { exteriorVisible: true } : {}),
                      },
                    })
                  }
                  className="accent-[#38bdf8]"
                />
                <span>دورو / جزیره‌ای</span>
              </label>
            </div>
            <MaterialPicker
              data-testid="parametric-back-material"
              label="متریال پشتی"
              valueMaterialId={cfg.back.materialId}
              valueMaterialType={cfg.back.materialType}
              requiredThicknessMm={cfg.back.thicknessMm}
              onChange={(mat) =>
                applyFurniturePatch({
                  back: {
                    ...cfg.back,
                    materialId: mat.id,
                    materialType: mat.nameFa,
                    thicknessMm: mat.nominalThicknessMm,
                  },
                })
              }
            />
          </>
        )}
      </div>

      {/* 6. Island Countertop Overhangs & Plinth */}
      <div ref={el => { groups.current[3] = el; }} className="space-y-2 rounded border border-[#3a3d45] bg-[#1c1e22] p-2.5">
        <div className="flex items-center justify-between">
          <span className="font-bold text-white">۶. صفحه تاپس / جزیره و پاخور</span>
          <label className="inline-flex cursor-pointer items-center gap-1 text-[11px]">
            <input
              type="checkbox"
              data-testid="parametric-countertop-toggle"
              checked={Boolean(cfg.countertop?.enabled)}
              onChange={(e) =>
                applyFurniturePatch({
                  countertop: {
                    ...(cfg.countertop ?? {}),
                    enabled: e.target.checked,
                    thicknessMm: cfg.countertop?.thicknessMm ?? 36,
                    overhangLeftMm: cfg.countertop?.overhangLeftMm ?? 0,
                    overhangRightMm: cfg.countertop?.overhangRightMm ?? 0,
                    overhangFrontMm: cfg.countertop?.overhangFrontMm ?? 0,
                    overhangBackMm: cfg.countertop?.overhangBackMm ?? 0,
                    cornerRadiusMm: cfg.countertop?.cornerRadiusMm ?? 0,
                    cutouts: cfg.countertop?.cutouts ?? [],
                  },
                })
              }
              className="accent-[#2dd4bf]"
            />
            <span>صفحه با پیش‌آمدگی</span>
          </label>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <label className="space-y-0.5">
            <span className="text-[10px] text-[#9ca3af]">پاخور ({displayUnit})</span>
            <StudioNumberInput
              variant="raw"
              displayUnit={displayUnit}
              min={0}
              value={cfg.plinthHeightMm}
              onCommit={(v) => applyFurniturePatch({ plinthHeightMm: v })}
              className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 font-mono text-xs text-white"
            />
          </label>
          {cfg.countertop?.enabled && (
            <>
              <label className="space-y-0.5">
                <span className="text-[10px] text-[#9ca3af]">ضخامت صفحه ({displayUnit})</span>
                <StudioNumberInput
                  variant="raw"
                  displayUnit={displayUnit}
                  minExclusive={0}
                  value={cfg.countertop.thicknessMm}
                  onCommit={(v) =>
                    applyFurniturePatch({
                      countertop: { ...cfg.countertop!, thicknessMm: v },
                    })
                  }
                  className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 font-mono text-xs text-white"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[10px] text-[#9ca3af]">لبه چپ ({displayUnit})</span>
                <StudioNumberInput
                  variant="raw"
                  displayUnit={displayUnit}
                  min={0}
                  value={cfg.countertop.overhangLeftMm}
                  onCommit={(v) =>
                    applyFurniturePatch({
                      countertop: { ...cfg.countertop!, overhangLeftMm: v },
                    })
                  }
                  className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 font-mono text-xs text-white"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[10px] text-[#9ca3af]">لبه راست ({displayUnit})</span>
                <StudioNumberInput
                  variant="raw"
                  displayUnit={displayUnit}
                  min={0}
                  value={cfg.countertop.overhangRightMm}
                  onCommit={(v) =>
                    applyFurniturePatch({
                      countertop: { ...cfg.countertop!, overhangRightMm: v },
                    })
                  }
                  className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 font-mono text-xs text-white"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[10px] text-[#9ca3af]">لبه جلو ({displayUnit})</span>
                <StudioNumberInput
                  variant="raw"
                  displayUnit={displayUnit}
                  min={0}
                  value={cfg.countertop.overhangFrontMm}
                  onCommit={(v) =>
                    applyFurniturePatch({
                      countertop: { ...cfg.countertop!, overhangFrontMm: v },
                    })
                  }
                  className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 font-mono text-xs text-white"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[10px] text-[#9ca3af]">لبه پشت ({displayUnit})</span>
                <StudioNumberInput
                  variant="raw"
                  displayUnit={displayUnit}
                  min={0}
                  data-testid="parametric-overhang-back"
                  value={cfg.countertop.overhangBackMm}
                  onCommit={(v) =>
                    applyFurniturePatch({
                      countertop: { ...cfg.countertop!, overhangBackMm: v },
                    })
                  }
                  className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 font-mono text-xs text-white"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[10px] text-[#9ca3af]">شعاع گوشه ({displayUnit})</span>
                <StudioNumberInput
                  variant="raw"
                  displayUnit={displayUnit}
                  min={0}
                  data-testid="parametric-countertop-corner-radius"
                  value={cfg.countertop.cornerRadiusMm ?? 0}
                  onCommit={(v) =>
                    applyFurniturePatch({
                      countertop: { ...cfg.countertop!, cornerRadiusMm: v },
                    })
                  }
                  className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 font-mono text-xs text-white"
                />
              </label>
            </>
          )}
        </div>

        {cfg.countertop?.enabled && (
          <div className="space-y-2 border-t border-[#323640] pt-2">
            {/* Countertop Cutouts (Sink / Hob / Grommet) */}
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="text-[10.5px] font-semibold text-[#7dd3fc]">
                برش‌های صفحه ({(cfg.countertop.cutouts ?? []).length})
              </span>
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    { purpose: "SINK", shape: "RECT", w: 760, h: 480, label: "برش سینک", tid: "parametric-add-sink-cutout" },
                    { purpose: "HOB", shape: "RECT", w: 560, h: 490, label: "برش گاز", tid: "parametric-add-hob-cutout" },
                    { purpose: "GROMMET", shape: "CIRCLE", w: 60, h: 60, label: "سوراخ کابل", tid: "parametric-add-grommet-cutout" },
                  ] as const
                ).map((preset) => (
                  <button
                    key={preset.purpose}
                    type="button"
                    data-testid={preset.tid}
                    onClick={() =>
                      applyFurniturePatch({
                        countertop: {
                          ...cfg.countertop!,
                          cutouts: [
                            ...(cfg.countertop!.cutouts ?? []),
                            {
                              id: `cut-${Date.now().toString(36)}`,
                              label: preset.label,
                              purpose: preset.purpose,
                              shape: preset.shape,
                              xMm: Math.max(80, Math.round((cfg.totalLengthMm - preset.w) / 2)),
                              yMm: Math.max(60, Math.round((cfg.totalDepthMm - preset.h) / 2)),
                              widthMm: preset.w,
                              heightMm: preset.h,
                              diameterMm: 60,
                              cornerRadiusMm: 15,
                            },
                          ],
                        },
                      })
                    }
                    className="inline-flex items-center gap-0.5 rounded border border-[#454a54] bg-[#24262b] px-1.5 py-0.5 text-[10px] hover:border-[#38bdf8]"
                  >
                    <Plus className="size-2.5" /> {preset.label}
                  </button>
                ))}
              </div>
            </div>
            {(cfg.countertop.cutouts ?? []).map((cut, cIdx) => {
              const updateCut = (patch: Partial<typeof cut>) => {
                const next = [...(cfg.countertop!.cutouts ?? [])];
                next[cIdx] = { ...cut, ...patch };
                applyFurniturePatch({ countertop: { ...cfg.countertop!, cutouts: next } });
              };
              return (
                <div key={cut.id} className="space-y-1 rounded bg-[#24262b] p-1.5 text-[10px]">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#e5e7eb]">{cut.label ?? cut.purpose}</span>
                    <button
                      type="button"
                      aria-label={`حذف برش ${cIdx + 1}`}
                      onClick={() =>
                        applyFurniturePatch({
                          countertop: {
                            ...cfg.countertop!,
                            cutouts: (cfg.countertop!.cutouts ?? []).filter((x) => x.id !== cut.id),
                          },
                        })
                      }
                      className="text-rose-400"
                    >
                      <Trash2 className="size-3" />
                    </button>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    <label className="space-y-0.5">
                      <span className="text-[9px] text-[#9ca3af]">X</span>
                      <StudioNumberInput
                        variant="raw"
                        displayUnit={displayUnit}
                        min={0}
                        value={cut.xMm}
                        onCommit={(v) => updateCut({ xMm: v })}
                        className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[9px] text-[#9ca3af]">Y</span>
                      <StudioNumberInput
                        variant="raw"
                        displayUnit={displayUnit}
                        min={0}
                        value={cut.yMm}
                        onCommit={(v) => updateCut({ yMm: v })}
                        className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                      />
                    </label>
                    {cut.shape === "CIRCLE" ? (
                      <label className="col-span-2 space-y-0.5">
                        <span className="text-[9px] text-[#9ca3af]">قطر</span>
                        <StudioNumberInput
                          variant="raw"
                          displayUnit={displayUnit}
                          minExclusive={0}
                          value={cut.diameterMm}
                          onCommit={(v) => updateCut({ diameterMm: v })}
                          className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                        />
                      </label>
                    ) : (
                      <>
                        <label className="space-y-0.5">
                          <span className="text-[9px] text-[#9ca3af]">عرض</span>
                          <StudioNumberInput
                            variant="raw"
                            displayUnit={displayUnit}
                            minExclusive={0}
                            value={cut.widthMm}
                            onCommit={(v) => updateCut({ widthMm: v })}
                            className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-[9px] text-[#9ca3af]">عمق</span>
                          <StudioNumberInput
                            variant="raw"
                            displayUnit={displayUnit}
                            minExclusive={0}
                            value={cut.heightMm}
                            onCommit={(v) => updateCut({ heightMm: v })}
                            className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                          />
                        </label>
                      </>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Dual-Height Bar Tier */}
            <div className="space-y-1.5 border-t border-[#323640] pt-1.5">
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[10.5px] font-semibold text-[#5eead4]">
                <input
                  type="checkbox"
                  data-testid="parametric-bar-tier-toggle"
                  checked={Boolean(cfg.countertop.barTier?.enabled)}
                  onChange={(e) =>
                    applyFurniturePatch({
                      countertop: {
                        ...cfg.countertop!,
                        barTier: {
                          enabled: e.target.checked,
                          elevationAboveCounterMm: cfg.countertop?.barTier?.elevationAboveCounterMm ?? 150,
                          depthMm: cfg.countertop?.barTier?.depthMm ?? 320,
                          thicknessMm: cfg.countertop?.barTier?.thicknessMm ?? 36,
                          side: cfg.countertop?.barTier?.side ?? "BACK",
                        },
                      },
                    })
                  }
                  className="accent-[#2dd4bf]"
                />
                <span>طبقه بار دوارتفاع (Bar Tier)</span>
              </label>
              {cfg.countertop.barTier?.enabled && (
                <div className="grid grid-cols-4 gap-1 text-[10px]">
                  <label className="space-y-0.5">
                    <span className="text-[9px] text-[#9ca3af]">اختلاف ارتفاع</span>
                    <StudioNumberInput
                      variant="raw"
                      displayUnit={displayUnit}
                      minExclusive={0}
                      value={cfg.countertop.barTier.elevationAboveCounterMm}
                      onCommit={(v) =>
                        applyFurniturePatch({
                          countertop: {
                            ...cfg.countertop!,
                            barTier: { ...cfg.countertop!.barTier!, elevationAboveCounterMm: v },
                          },
                        })
                      }
                      className="h-6 w-full rounded border border-[#454a54] bg-[#24262b] px-1 font-mono"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-[9px] text-[#9ca3af]">عمق بار</span>
                    <StudioNumberInput
                      variant="raw"
                      displayUnit={displayUnit}
                      minExclusive={0}
                      value={cfg.countertop.barTier.depthMm}
                      onCommit={(v) =>
                        applyFurniturePatch({
                          countertop: {
                            ...cfg.countertop!,
                            barTier: { ...cfg.countertop!.barTier!, depthMm: v },
                          },
                        })
                      }
                      className="h-6 w-full rounded border border-[#454a54] bg-[#24262b] px-1 font-mono"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-[9px] text-[#9ca3af]">ضخامت</span>
                    <StudioNumberInput
                      variant="raw"
                      displayUnit={displayUnit}
                      minExclusive={0}
                      value={cfg.countertop.barTier.thicknessMm}
                      onCommit={(v) =>
                        applyFurniturePatch({
                          countertop: {
                            ...cfg.countertop!,
                            barTier: { ...cfg.countertop!.barTier!, thicknessMm: v },
                          },
                        })
                      }
                      className="h-6 w-full rounded border border-[#454a54] bg-[#24262b] px-1 font-mono"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-[9px] text-[#9ca3af]">سمت</span>
                    <select
                      value={cfg.countertop.barTier.side}
                      onChange={(e) =>
                        applyFurniturePatch({
                          countertop: {
                            ...cfg.countertop!,
                            barTier: {
                              ...cfg.countertop!.barTier!,
                              side: e.target.value as "BACK" | "FRONT" | "LEFT" | "RIGHT",
                            },
                          },
                        })
                      }
                      className="h-6 w-full rounded border border-[#454a54] bg-[#24262b] px-1 text-[10px] text-white"
                    >
                      <option value="BACK">پشت</option>
                      <option value="FRONT">جلو</option>
                      <option value="LEFT">چپ</option>
                      <option value="RIGHT">راست</option>
                    </select>
                  </label>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 7. Zones / Bays */}
      <div ref={el => { groups.current[4] = el; }} className="space-y-2 rounded border border-[#3a3d45] bg-[#1c1e22] p-2.5">
        <div className="flex items-center justify-between">
          <span className="font-bold text-white">۷. دهانه‌ها و درب/کشوها ({cfg.zones.length})</span>
          <button
            type="button"
            data-testid="parametric-add-zone-btn"
            onClick={() =>
              applyFurniturePatch({
                zones: [
                  ...cfg.zones,
                  {
                    id: `z-${Date.now().toString(36)}`,
                    side: "FRONT",
                    kind: "CABINET",
                    widthMode: "FLEX",
                    weight: 1,
                    front: "DOOR",
                    leafCount: 1,
                    drawerCount: 0,
                    doorOuterGapMm: 2,
                    doorCenterGapMm: 2,
                    frameWidthMm: 60,
                    glassClearanceMm: 2,
                  },
                ],
              })
            }
            className="inline-flex items-center gap-1 rounded border border-[#454a54] px-2 py-0.5 text-[10.5px] hover:border-[#38bdf8]"
          >
            <Plus className="size-3" /> دهانه
          </button>
        </div>
        {cfg.zones.map((z, idx) => {
          const updateZoneItem = (patch: Partial<typeof z>) => {
            const next = [...cfg.zones];
            next[idx] = { ...z, ...patch };
            applyFurniturePatch({ zones: next });
          };
          return (
            <div
              key={z.id}
              data-testid={`parametric-zone-card-${z.id}`}
              className="space-y-1.5 rounded border border-[#3a3d45] bg-[#24262b] p-2 text-[10.5px]"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  aria-label={`وجه دهانه ${idx + 1}`}
                  data-testid={`parametric-zone-side-${z.id}`}
                  value={z.side ?? "FRONT"}
                  onChange={(e) => updateZoneItem({ side: e.target.value as "FRONT" | "BACK" })}
                  className="h-6 rounded border border-[#454a54] bg-[#1c1e22] px-1 text-white"
                >
                  <option value="FRONT">جلو</option>
                  <option value="BACK">پشت</option>
                </select>
                <select
                  aria-label={`نوع دهانه ${idx + 1}`}
                  data-testid={`parametric-zone-kind-${z.id}`}
                  value={z.kind}
                  onChange={(e) => updateZoneItem({ kind: e.target.value as typeof z.kind })}
                  className="h-6 rounded border border-[#454a54] bg-[#1c1e22] px-1 text-white"
                >
                  <option value="CABINET">کابینت</option>
                  <option value="OPEN">دهانه باز</option>
                  <option value="SHELF_BAY">ستون طبقات</option>
                  <option value="DRAWER_STACK">ستون کشو</option>
                  <option value="DECOR">دکور</option>
                </select>
                <select
                  aria-label={`نمای دهانه ${idx + 1}`}
                  value={z.front}
                  onChange={(e) => updateZoneItem({ front: e.target.value as typeof z.front })}
                  className="h-6 rounded border border-[#454a54] bg-[#1c1e22] px-1 text-white"
                >
                  <option value="OPEN">باز</option>
                  <option value="DOOR">درب چوبی</option>
                  <option value="GLASS_DOOR">درب شیشه‌خور</option>
                </select>
                <select
                  aria-label={`حالت عرض دهانه ${idx + 1}`}
                  data-testid={`parametric-zone-widthmode-${z.id}`}
                  value={z.widthMode}
                  onChange={(e) =>
                    updateZoneItem({
                      widthMode: e.target.value as typeof z.widthMode,
                      ...(e.target.value === "FIXED_MM" && !z.widthMm ? { widthMm: 450 } : {}),
                    })
                  }
                  className="h-6 rounded border border-[#454a54] bg-[#1c1e22] px-1 text-white"
                >
                  <option value="FLEX">توزیع انعطاف‌پذیر</option>
                  <option value="FIXED_MM">عرض ثابت ({displayUnit})</option>
                </select>
                <button
                  type="button"
                  aria-label={`حذف دهانه ${idx + 1}`}
                  onClick={() => applyFurniturePatch({ zones: cfg.zones.filter((x) => x.id !== z.id) })}
                  className="mr-auto text-rose-400"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {z.widthMode === "FIXED_MM" ? (
                  <label className="space-y-0.5">
                    <span className="text-[9.5px] text-[#9ca3af]">عرض ({displayUnit})</span>
                    <StudioNumberInput
                      variant="raw"
                      displayUnit={displayUnit}
                      minExclusive={0}
                      data-testid={`parametric-zone-width-${z.id}`}
                      value={z.widthMm ?? 450}
                      onCommit={(mm) => updateZoneItem({ widthMm: mm })}
                      className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                    />
                  </label>
                ) : (
                  <label className="space-y-0.5">
                    <span className="text-[9.5px] text-[#9ca3af]">ضریب عرض</span>
                    <StudioNumberInput
                      variant="raw"
                      minExclusive={0}
                      data-testid={`parametric-zone-weight-${z.id}`}
                      value={z.weight ?? 1}
                      onCommit={(w) => updateZoneItem({ weight: w })}
                      className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                    />
                  </label>
                )}
                <label className="space-y-0.5">
                  <span className="text-[9.5px] text-[#9ca3af]">تعداد لنگه</span>
                  <StudioNumberInput
                    variant="raw"
                    integer
                    min={1}
                    max={4}
                    value={z.leafCount}
                    onCommit={(n) => updateZoneItem({ leafCount: Math.max(1, n) })}
                    className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[9.5px] text-[#9ca3af]">تعداد کشو</span>
                  <StudioNumberInput
                    variant="raw"
                    integer
                    min={0}
                    data-testid={`parametric-zone-drawers-${z.id}`}
                    value={z.drawerCount ?? 0}
                    onCommit={(n) => updateZoneItem({ drawerCount: Math.max(0, n) })}
                    className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[9.5px] text-[#9ca3af]">لقی بیرونی ({displayUnit})</span>
                  <StudioNumberInput
                    variant="raw"
                    displayUnit={displayUnit}
                    min={0}
                    value={z.doorOuterGapMm ?? 2}
                    onCommit={(mm) => updateZoneItem({ doorOuterGapMm: mm })}
                    className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[9.5px] text-[#9ca3af]">درز میانی ({displayUnit})</span>
                  <StudioNumberInput
                    variant="raw"
                    displayUnit={displayUnit}
                    min={0}
                    value={z.doorCenterGapMm ?? 2}
                    onCommit={(mm) => updateZoneItem({ doorCenterGapMm: mm })}
                    className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                  />
                </label>
                {z.front === "GLASS_DOOR" && (
                  <>
                    <label className="space-y-0.5">
                      <span className="text-[9.5px] text-[#9ca3af]">عرض قاب ({displayUnit})</span>
                      <StudioNumberInput
                        variant="raw"
                        displayUnit={displayUnit}
                        minExclusive={0}
                        value={z.frameWidthMm ?? 60}
                        onCommit={(mm) => updateZoneItem({ frameWidthMm: mm })}
                        className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[9.5px] text-[#9ca3af]">لقی شیشه ({displayUnit})</span>
                      <StudioNumberInput
                        variant="raw"
                        displayUnit={displayUnit}
                        min={0}
                        value={z.glassClearanceMm ?? 2}
                        onCommit={(mm) => updateZoneItem({ glassClearanceMm: mm })}
                        className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                      />
                    </label>
                  </>
                )}
              </div>
              <details className="border-t border-[#323640] pt-1 text-[10px]">
                <summary className="cursor-pointer text-[#9ca3af] hover:text-white">
                  چیدمان دقیق و رنگ دهانه
                </summary>
                <div className="mt-1.5 grid grid-cols-3 gap-1">
                  <label className="space-y-0.5">
                    <span className="text-[9px] text-[#9ca3af]">شروع X ({displayUnit})</span>
                    <StudioNumberInput
                      variant="raw"
                      displayUnit={displayUnit}
                      min={0}
                      value={z.startXMm ?? 0}
                      onCommit={(mm) => updateZoneItem({ startXMm: mm > 0 ? mm : undefined })}
                      className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-[9px] text-[#9ca3af]">ارتفاع کف ({displayUnit})</span>
                    <StudioNumberInput
                      variant="raw"
                      displayUnit={displayUnit}
                      min={0}
                      value={z.bottomElevationMm ?? cfg.plinthHeightMm}
                      onCommit={(mm) => updateZoneItem({ bottomElevationMm: mm })}
                      className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-[9px] text-[#9ca3af]">ارتفاع ({displayUnit})</span>
                    <StudioNumberInput
                      variant="raw"
                      displayUnit={displayUnit}
                      minExclusive={0}
                      value={z.heightMm ?? Math.max(100, cfg.lowerHeightMm - 18)}
                      onCommit={(mm) => updateZoneItem({ heightMm: mm })}
                      className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-[9px] text-[#9ca3af]">عمق ({displayUnit})</span>
                    <StudioNumberInput
                      variant="raw"
                      displayUnit={displayUnit}
                      minExclusive={0}
                      value={z.depthMm ?? cfg.totalDepthMm}
                      onCommit={(mm) => updateZoneItem({ depthMm: mm })}
                      className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                    />
                  </label>
                  <label className="col-span-2 space-y-0.5">
                    <span className="text-[9px] text-[#9ca3af]">رنگ / روکش اختصاصی</span>
                    <input
                      type="text"
                      placeholder="مثلاً WALNUT_MATTE"
                      defaultValue={z.finish ?? ""}
                      onBlur={(e) => {
                        const val = e.target.value.trim();
                        updateZoneItem({ finish: val || undefined });
                      }}
                      className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1.5 text-[10px] text-white"
                    />
                  </label>
                </div>
              </details>
            </div>
          );
        })}
      </div>

      {/* 8 & 9. Shelves & Dividers */}
      <div ref={el => { groups.current[5] = el; }} className="space-y-2 rounded border border-[#3a3d45] bg-[#1c1e22] p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <span className="font-bold text-white">۸. طبقات ({cfg.shelves.length}) و جداکننده‌ها ({cfg.dividers.length})</span>
          <div className="flex flex-wrap gap-1">
            {cfg.shelves.length > 0 && (
              <button
                type="button"
                data-testid="parametric-equal-shelves-btn"
                onClick={() => {
                  const minY = (cfg.plinthHeightMm ?? 0) + 18;
                  const maxY = cfg.totalHeightMm - (cfg.topStyle.thicknessMm ?? 18);
                  const count = cfg.shelves.length;
                  const step = (maxY - minY) / (count + 1);
                  const next = cfg.shelves.map((sh, i) => ({
                    ...sh,
                    elevationFromFloorMm: Math.round(minY + step * (i + 1)),
                  }));
                  applyFurniturePatch({ shelves: next });
                }}
                className="inline-flex items-center gap-0.5 rounded border border-[#2dd4bf]/40 bg-[#0f766e]/20 px-1.5 py-0.5 text-[10px] text-[#5eead4]"
              >
                <Equal className="size-3" /> توزیع مساوی
              </button>
            )}
            <button
              type="button"
              data-testid="parametric-add-shelf-btn"
              onClick={() =>
                applyFurniturePatch({
                  shelves: [
                    ...cfg.shelves,
                    {
                      id: `sh-${Date.now().toString(36)}`,
                      kind: "SHELF",
                      elevationFromFloorMm: Math.round(cfg.totalHeightMm * 0.5),
                      thicknessMm: 18,
                      frontSetbackMm: 0,
                    },
                  ],
                })
              }
              className="inline-flex items-center gap-0.5 rounded border border-[#454a54] px-1.5 py-0.5 text-[10px]"
            >
              <Plus className="size-3" /> طبقه
            </button>
            <button
              type="button"
              data-testid="parametric-add-divider-btn"
              onClick={() =>
                applyFurniturePatch({
                  dividers: [
                    ...cfg.dividers,
                    {
                      id: `div-${Date.now().toString(36)}`,
                      xMm: Math.round(cfg.totalLengthMm * 0.5),
                      thicknessMm: 18,
                      bottomYMm: cfg.plinthHeightMm + 18,
                    },
                  ],
                })
              }
              className="inline-flex items-center gap-0.5 rounded border border-[#454a54] px-1.5 py-0.5 text-[10px]"
            >
              <Plus className="size-3" /> جداکننده
            </button>
          </div>
        </div>
        {cfg.shelves.map((sh, idx) => {
          const updateShelf = (patch: Partial<typeof sh>) => {
            const next = [...cfg.shelves];
            next[idx] = { ...sh, ...patch };
            applyFurniturePatch({ shelves: next });
          };
          return (
            <div
              key={sh.id}
              data-testid={`parametric-shelf-card-${sh.id}`}
              className="space-y-1.5 rounded bg-[#24262b] p-2 text-[10.5px]"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="font-semibold text-[#7dd3fc]">طبقه {idx + 1}</span>
                <select
                  aria-label={`نوع طبقه ${idx + 1}`}
                  value={sh.kind}
                  onChange={(e) => updateShelf({ kind: e.target.value as typeof sh.kind })}
                  className="h-6 rounded border border-[#454a54] bg-[#1c1e22] px-1 text-[10px] text-white"
                >
                  <option value="SHELF">طبقه استاندارد</option>
                  <option value="FLOATING_SHELF">طبقه شناور (شلف)</option>
                </select>
                <button
                  type="button"
                  aria-label={`حذف طبقه ${idx + 1}`}
                  onClick={() => applyFurniturePatch({ shelves: cfg.shelves.filter((x) => x.id !== sh.id) })}
                  className="text-rose-400"
                >
                  <Trash2 className="size-3" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1">
                <label className="space-y-0.5">
                  <span className="text-[9.5px] text-[#9ca3af]">ارتفاع از کف ({displayUnit})</span>
                  <StudioNumberInput
                    variant="raw"
                    displayUnit={displayUnit}
                    min={0}
                    value={sh.elevationFromFloorMm}
                    onCommit={(v) => updateShelf({ elevationFromFloorMm: v })}
                    className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[9.5px] text-[#9ca3af]">ضخامت ({displayUnit})</span>
                  <StudioNumberInput
                    variant="raw"
                    displayUnit={displayUnit}
                    minExclusive={0}
                    value={sh.thicknessMm ?? 18}
                    onCommit={(v) => updateShelf({ thicknessMm: v })}
                    className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[9.5px] text-[#9ca3af]">عمق ({displayUnit})</span>
                  <StudioNumberInput
                    variant="raw"
                    displayUnit={displayUnit}
                    minExclusive={0}
                    value={sh.depthMm ?? Math.max(100, cfg.totalDepthMm - (sh.frontSetbackMm ?? 0))}
                    onCommit={(v) => updateShelf({ depthMm: v })}
                    className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[9.5px] text-[#9ca3af]">عقب‌نشینی جلو ({displayUnit})</span>
                  <StudioNumberInput
                    variant="raw"
                    displayUnit={displayUnit}
                    min={0}
                    value={sh.frontSetbackMm ?? 0}
                    onCommit={(v) => updateShelf({ frontSetbackMm: v })}
                    className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                  />
                </label>
                {cfg.zones.length > 0 && (
                  <label className="col-span-2 space-y-0.5">
                    <span className="text-[9.5px] text-[#9ca3af]">دهانه / محدوده</span>
                    <select
                      value={sh.zoneId ?? ""}
                      onChange={(e) =>
                        updateShelf({ zoneId: e.target.value ? e.target.value : undefined })
                      }
                      className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 text-[10px] text-white"
                    >
                      <option value="">کل دهانه سازه</option>
                      {cfg.zones.map((z, zIdx) => (
                        <option key={z.id} value={z.id}>
                          دهانه {zIdx + 1}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            </div>
          );
        })}

        {cfg.dividers.map((dv, idx) => {
          const updateDivider = (patch: Partial<typeof dv>) => {
            const next = [...cfg.dividers];
            next[idx] = { ...dv, ...patch };
            applyFurniturePatch({ dividers: next });
          };
          return (
            <div
              key={dv.id}
              data-testid={`parametric-divider-card-${dv.id}`}
              className="space-y-1.5 rounded border border-[#323640] bg-[#24262b] p-2 text-[10.5px]"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-amber-300">جداکننده عمودی {idx + 1}</span>
                <button
                  type="button"
                  aria-label={`حذف جداکننده ${idx + 1}`}
                  onClick={() =>
                    applyFurniturePatch({ dividers: cfg.dividers.filter((x) => x.id !== dv.id) })
                  }
                  className="text-rose-400"
                >
                  <Trash2 className="size-3" />
                </button>
              </div>
              <div className="grid grid-cols-4 gap-1">
                <label className="space-y-0.5">
                  <span className="text-[9.5px] text-[#9ca3af]">موقعیت X ({displayUnit})</span>
                  <StudioNumberInput
                    variant="raw"
                    displayUnit={displayUnit}
                    allowNegative
                    value={dv.xMm}
                    onCommit={(v) => updateDivider({ xMm: v })}
                    className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[9.5px] text-[#9ca3af]">ضخامت ({displayUnit})</span>
                  <StudioNumberInput
                    variant="raw"
                    displayUnit={displayUnit}
                    minExclusive={0}
                    value={dv.thicknessMm ?? 18}
                    onCommit={(v) => updateDivider({ thicknessMm: v })}
                    className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[9.5px] text-[#9ca3af]">کف Y ({displayUnit})</span>
                  <StudioNumberInput
                    variant="raw"
                    displayUnit={displayUnit}
                    min={0}
                    value={dv.bottomYMm ?? 0}
                    onCommit={(v) => updateDivider({ bottomYMm: v })}
                    className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[9.5px] text-[#9ca3af]">سقف Y ({displayUnit})</span>
                  <StudioNumberInput
                    variant="raw"
                    displayUnit={displayUnit}
                    minExclusive={0}
                    value={dv.topYMm ?? cfg.totalHeightMm - (cfg.topStyle.thicknessMm ?? 18)}
                    onCommit={(v) => updateDivider({ topYMm: v })}
                    className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                  />
                </label>
              </div>
            </div>
          );
        })}
      </div>

      {/* 10 & 11. Stemware Racks (3 Modes) & Lighting Liners */}
      <div ref={el => { groups.current[6] = el; }} className="space-y-2 rounded border border-[#3a3d45] bg-[#1c1e22] p-2.5">
        <div className="flex items-center justify-between">
          <span className="font-bold text-white">۹. جاگیلاسی ({cfg.stemwareRacks.length})</span>
          <button
            type="button"
            data-testid="parametric-add-stemware-btn"
            onClick={() =>
              applyFurniturePatch({
                stemwareRacks: [
                  ...cfg.stemwareRacks,
                  {
                    id: `rack-${Date.now().toString(36)}`,
                    mode: "HARDWARE_ACCESSORY",
                    widthMm: 360,
                    depthMm: 240,
                    heightMm: 32,
                    railCount: 3,
                    pitchMm: 90,
                    slotWidthMm: 22,
                  },
                ],
              })
            }
            className="inline-flex items-center gap-1 rounded border border-[#454a54] px-2 py-0.5 text-[10.5px]"
          >
            <Plus className="size-3" /> جاگیلاسی
          </button>
        </div>
        {cfg.stemwareRacks.map((rk, idx) => {
          const updateRack = (patch: Partial<typeof rk>) => {
            const next = [...cfg.stemwareRacks];
            next[idx] = { ...rk, ...patch };
            applyFurniturePatch({ stemwareRacks: next });
          };
          return (
            <div key={rk.id} className="space-y-1.5 rounded bg-[#24262b] p-2 text-[10.5px]">
              <div className="flex items-center justify-between gap-1">
                <select
                  data-testid={`stemware-mode-${rk.id}`}
                  value={rk.mode}
                  onChange={(e) => updateRack({ mode: e.target.value as typeof rk.mode })}
                  className="h-6 flex-1 rounded border border-[#454a54] bg-[#1c1e22] px-1 text-white"
                >
                  <option value="HARDWARE_ACCESSORY">یراق آماده</option>
                  <option value="INDEPENDENT_PART">قطعه چوبی جداگانه</option>
                  <option value="MACHINING_ONLY">ماشین‌کاری شیار روی طبقه</option>
                </select>
                <button
                  type="button"
                  onClick={() =>
                    applyFurniturePatch({
                      stemwareRacks: cfg.stemwareRacks.filter((x) => x.id !== rk.id),
                    })
                  }
                  className="text-rose-400"
                >
                  <Trash2 className="size-3" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1">
                <label className="space-y-0.5">
                  <span className="text-[9.5px] text-[#9ca3af]">عرض ({displayUnit})</span>
                  <StudioNumberInput
                    variant="raw"
                    displayUnit={displayUnit}
                    minExclusive={0}
                    value={rk.widthMm}
                    onCommit={(v) => updateRack({ widthMm: v })}
                    className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[9.5px] text-[#9ca3af]">عمق ({displayUnit})</span>
                  <StudioNumberInput
                    variant="raw"
                    displayUnit={displayUnit}
                    minExclusive={0}
                    value={rk.depthMm}
                    onCommit={(v) => updateRack({ depthMm: v })}
                    className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[9.5px] text-[#9ca3af]">ارتفاع ({displayUnit})</span>
                  <StudioNumberInput
                    variant="raw"
                    displayUnit={displayUnit}
                    minExclusive={0}
                    value={rk.heightMm}
                    onCommit={(v) => updateRack({ heightMm: v })}
                    className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[9.5px] text-[#9ca3af]">تعداد ریل</span>
                  <StudioNumberInput
                    variant="raw"
                    integer
                    min={1}
                    value={rk.railCount}
                    onCommit={(v) => updateRack({ railCount: Math.max(1, v) })}
                    className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[9.5px] text-[#9ca3af]">گام ریل ({displayUnit})</span>
                  <StudioNumberInput
                    variant="raw"
                    displayUnit={displayUnit}
                    minExclusive={0}
                    value={rk.pitchMm}
                    onCommit={(v) => updateRack({ pitchMm: v })}
                    className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[9.5px] text-[#9ca3af]">عرض شیار ({displayUnit})</span>
                  <StudioNumberInput
                    variant="raw"
                    displayUnit={displayUnit}
                    minExclusive={0}
                    value={rk.slotWidthMm}
                    onCommit={(v) => updateRack({ slotWidthMm: v })}
                    className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[9.5px] text-[#9ca3af]">X ({displayUnit})</span>
                  <StudioNumberInput
                    variant="raw"
                    displayUnit={displayUnit}
                    min={0}
                    value={rk.xMm ?? 0}
                    onCommit={(v) => updateRack({ xMm: v })}
                    className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[9.5px] text-[#9ca3af]">Y ({displayUnit})</span>
                  <StudioNumberInput
                    variant="raw"
                    displayUnit={displayUnit}
                    min={0}
                    value={rk.yMm ?? 0}
                    onCommit={(v) => updateRack({ yMm: v })}
                    className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                  />
                </label>
                {cfg.shelves.length > 0 && (
                  <label className="space-y-0.5">
                    <span className="text-[9.5px] text-[#9ca3af]">طبقه متصل</span>
                    <select
                      value={rk.shelfId ?? ""}
                      onChange={(e) =>
                        updateRack({ shelfId: e.target.value ? e.target.value : undefined })
                      }
                      className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 text-[10px] text-white"
                    >
                      <option value="">بدون اتصال</option>
                      {cfg.shelves.map((sh, sIdx) => (
                        <option key={sh.id} value={sh.id}>
                          طبقه {sIdx + 1}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            </div>
          );
        })}

        <div className="border-t border-[#3a3d45] pt-2">
          <div className="mb-1 font-bold text-white">۱۰. محل‌های لاینر نوری</div>
          <div className="flex flex-wrap gap-2">
            {LINER_LOCATIONS.map((loc) => {
              const active = cfg.linerLocations.includes(loc.key);
              return (
                <label key={loc.key} className="inline-flex cursor-pointer items-center gap-1 text-[10.5px]">
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={(e) => {
                      const next = e.target.checked
                        ? Array.from(new Set([...cfg.linerLocations, loc.key]))
                        : cfg.linerLocations.filter((l) => l !== loc.key);
                      applyFurniturePatch({ linerLocations: next });
                    }}
                    className="accent-[#38bdf8]"
                  />
                  <span>{loc.labelFa}</span>
                </label>
              );
            })}
          </div>
        </div>
      </div>

      {/* 11. Attached Linear Trims (Crown / Plinth Trim / Under-Light) */}
      <div ref={el => { groups.current[7] = el; }} className="space-y-2 rounded border border-[#3a3d45] bg-[#1c1e22] p-2.5">
        <div className="font-bold text-white">۱۱. تاج، پاخور و زیرچراغی متصل</div>
        <div className="space-y-1.5 text-[10.5px]">
          <label className="inline-flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              data-testid="parametric-attached-crown-toggle"
              checked={Boolean(cfg.attachedTrims?.crown?.enabled)}
              onChange={(e) =>
                applyFurniturePatch({
                  attachedTrims: {
                    ...(cfg.attachedTrims ?? {}),
                    crown: {
                      enabled: e.target.checked,
                      wrapSides: cfg.attachedTrims?.crown?.wrapSides ?? "THREE_SIDED",
                      heightMm: cfg.attachedTrims?.crown?.heightMm ?? 100,
                      thicknessMm: cfg.attachedTrims?.crown?.thicknessMm ?? 18,
                      profile: cfg.attachedTrims?.crown?.profile ?? "THREE_STEP",
                      topCapMode: cfg.attachedTrims?.crown?.topCapMode ?? "NONE",
                      setbackFromUnitFrontMm: cfg.attachedTrims?.crown?.setbackFromUnitFrontMm ?? 0,
                      coatingMode: cfg.attachedTrims?.crown?.coatingMode ?? "POLYURETHANE",
                    },
                  },
                })
              }
              className="accent-[#2dd4bf]"
            />
            <span>تاج پیرامونی متصل</span>
          </label>
          {cfg.attachedTrims?.crown?.enabled && (
            <div className="grid grid-cols-3 gap-1 rounded bg-[#24262b] p-1.5">
              <label className="space-y-0.5">
                <span className="text-[9px] text-[#9ca3af]">دورپیچ</span>
                <select
                  value={cfg.attachedTrims.crown.wrapSides}
                  onChange={(e) =>
                    applyFurniturePatch({
                      attachedTrims: {
                        ...cfg.attachedTrims,
                        crown: { ...cfg.attachedTrims!.crown!, wrapSides: e.target.value as "FRONT_ONLY" | "FRONT_AND_LEFT" | "FRONT_AND_RIGHT" | "THREE_SIDED" },
                      },
                    })
                  }
                  className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 text-[10px]"
                >
                  <option value="FRONT_ONLY">فقط جلو</option>
                  <option value="FRONT_AND_LEFT">جلو + چپ</option>
                  <option value="FRONT_AND_RIGHT">جلو + راست</option>
                  <option value="THREE_SIDED">سه‌طرفه</option>
                </select>
              </label>
              <label className="space-y-0.5">
                <span className="text-[9px] text-[#9ca3af]">ارتفاع ({displayUnit})</span>
                <StudioNumberInput
                  variant="raw"
                  displayUnit={displayUnit}
                  minExclusive={0}
                  value={cfg.attachedTrims.crown.heightMm}
                  onCommit={(v) =>
                    applyFurniturePatch({
                      attachedTrims: {
                        ...cfg.attachedTrims,
                        crown: { ...cfg.attachedTrims!.crown!, heightMm: v },
                      },
                    })
                  }
                  className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[9px] text-[#9ca3af]">پروفیل</span>
                <select
                  value={cfg.attachedTrims.crown.profile}
                  onChange={(e) =>
                    applyFurniturePatch({
                      attachedTrims: {
                        ...cfg.attachedTrims,
                        crown: { ...cfg.attachedTrims!.crown!, profile: e.target.value as "FLAT" | "TWO_STEP" | "THREE_STEP" | "ARCHED" | "CLASSIC_OGEE" | "FLUTED" },
                      },
                    })
                  }
                  className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 text-[10px]"
                >
                  <option value="FLAT">تخت</option>
                  <option value="TWO_STEP">دوپله</option>
                  <option value="THREE_STEP">سه‌پله</option>
                  <option value="CLASSIC_OGEE">ابزار کلاسیک</option>
                  <option value="FLUTED">فلوت</option>
                </select>
              </label>
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                data-testid="parametric-attached-plinth-toggle"
                checked={Boolean(cfg.attachedTrims?.plinthTrim?.enabled)}
                onChange={(e) =>
                  applyFurniturePatch({
                    attachedTrims: {
                      ...(cfg.attachedTrims ?? {}),
                      plinthTrim: {
                        enabled: e.target.checked,
                        wrapSides: cfg.attachedTrims?.plinthTrim?.wrapSides ?? "THREE_SIDED",
                        heightMm: cfg.attachedTrims?.plinthTrim?.heightMm ?? 100,
                        thicknessMm: cfg.attachedTrims?.plinthTrim?.thicknessMm ?? 18,
                        linerEnabled: cfg.attachedTrims?.plinthTrim?.linerEnabled ?? true,
                        waterproofSeal: cfg.attachedTrims?.plinthTrim?.waterproofSeal ?? true,
                        coatingMode: cfg.attachedTrims?.plinthTrim?.coatingMode ?? "POLYURETHANE",
                      },
                    },
                  })
                }
                className="accent-[#38bdf8]"
              />
              <span>پاخور خطی لاینردار</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                data-testid="parametric-attached-underlight-toggle"
                checked={Boolean(cfg.attachedTrims?.underLight?.enabled)}
                onChange={(e) =>
                  applyFurniturePatch({
                    attachedTrims: {
                      ...(cfg.attachedTrims ?? {}),
                      underLight: {
                        enabled: e.target.checked,
                        wrapSides: cfg.attachedTrims?.underLight?.wrapSides ?? "FRONT_ONLY",
                        kind: cfg.attachedTrims?.underLight?.kind ?? "COVER_PANEL",
                        heightOrDepthMm: cfg.attachedTrims?.underLight?.heightOrDepthMm ?? 300,
                        thicknessMm: cfg.attachedTrims?.underLight?.thicknessMm ?? 18,
                        linerEnabled: cfg.attachedTrims?.underLight?.linerEnabled ?? true,
                        flangedFlush: cfg.attachedTrims?.underLight?.flangedFlush ?? true,
                        coatingMode: cfg.attachedTrims?.underLight?.coatingMode ?? "POLYURETHANE",
                      },
                    },
                  })
                }
                className="accent-[#38bdf8]"
              />
              <span>زیرچراغی متصل</span>
            </label>
          </div>
        </div>
      </div>

      {/* 12. Custom Freeform Parts */}
      <div ref={el => { groups.current[8] = el; }} className="space-y-2 rounded border border-[#3a3d45] bg-[#1c1e22] p-2.5">
        <div className="flex items-center justify-between">
          <span className="font-bold text-white">
            ۱۲. قطعات آزاد سفارشی ({(cfg.customParts ?? []).length})
          </span>
          <button
            type="button"
            data-testid="parametric-add-custom-part-btn"
            onClick={() =>
              applyFurniturePatch({
                customParts: [
                  ...(cfg.customParts ?? []),
                  {
                    id: `cp-${Date.now().toString(36)}`,
                    label: "قطعه سفارشی",
                    role: "CUSTOM",
                    orientation: "HORIZONTAL_BOARD",
                    widthMm: 600,
                    heightMm: 260,
                    thicknessMm: draft.projectDefaults.thicknessMm ?? 18,
                    xMm: 0,
                    yMm: Math.round(cfg.totalHeightMm * 0.6),
                    zMm: 0,
                    rotYDeg: 0,
                  },
                ],
              })
            }
            className="inline-flex items-center gap-1 rounded border border-[#454a54] px-2 py-0.5 text-[10.5px] hover:border-[#38bdf8]"
          >
            <Plus className="size-3" /> قطعه سفارشی
          </button>
        </div>
        {(cfg.customParts ?? []).map((cp, cpIdx) => {
          const updateCp = (patch: Partial<typeof cp>) => {
            const next = [...(cfg.customParts ?? [])];
            next[cpIdx] = { ...cp, ...patch };
            applyFurniturePatch({ customParts: next });
          };
          return (
            <div
              key={cp.id}
              data-testid={`parametric-custom-part-${cp.id}`}
              className="space-y-1.5 rounded bg-[#24262b] p-2 text-[10px]"
            >
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={cp.label}
                  onChange={(e) => updateCp({ label: e.target.value || "قطعه سفارشی" })}
                  className="h-6 min-w-0 flex-1 rounded border border-[#454a54] bg-[#1c1e22] px-1.5 text-[10.5px] text-white"
                />
                <select
                  value={cp.orientation}
                  onChange={(e) =>
                    updateCp({
                      orientation: e.target.value as "VERTICAL_FACE" | "VERTICAL_SIDE" | "HORIZONTAL_BOARD",
                    })
                  }
                  className="h-6 rounded border border-[#454a54] bg-[#1c1e22] px-1 text-[10px] text-white"
                >
                  <option value="HORIZONTAL_BOARD">افقی</option>
                  <option value="VERTICAL_FACE">عمودی روبرو</option>
                  <option value="VERTICAL_SIDE">دیواره کناری</option>
                </select>
                <button
                  type="button"
                  data-testid={`parametric-delete-custom-part-${cp.id}`}
                  onClick={() =>
                    applyFurniturePatch({
                      customParts: (cfg.customParts ?? []).filter((x) => x.id !== cp.id),
                    })
                  }
                  className="text-rose-400"
                >
                  <Trash2 className="size-3" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1">
                <label className="space-y-0.5">
                  <span className="text-[9px] text-[#9ca3af]">طول ({displayUnit})</span>
                  <StudioNumberInput
                    variant="raw"
                    displayUnit={displayUnit}
                    minExclusive={0}
                    value={cp.widthMm}
                    onCommit={(v) => updateCp({ widthMm: v })}
                    className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[9px] text-[#9ca3af]">عرض/عمق ({displayUnit})</span>
                  <StudioNumberInput
                    variant="raw"
                    displayUnit={displayUnit}
                    minExclusive={0}
                    value={cp.heightMm}
                    onCommit={(v) => updateCp({ heightMm: v })}
                    className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[9px] text-[#9ca3af]">ضخامت ({displayUnit})</span>
                  <StudioNumberInput
                    variant="raw"
                    displayUnit={displayUnit}
                    minExclusive={0}
                    value={cp.thicknessMm}
                    onCommit={(v) => updateCp({ thicknessMm: v })}
                    className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[9px] text-[#9ca3af]">X</span>
                  <StudioNumberInput
                    variant="raw"
                    displayUnit={displayUnit}
                    allowNegative
                    value={cp.xMm}
                    onCommit={(v) => updateCp({ xMm: v })}
                    className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[9px] text-[#9ca3af]">Y</span>
                  <StudioNumberInput
                    variant="raw"
                    displayUnit={displayUnit}
                    allowNegative
                    value={cp.yMm}
                    onCommit={(v) => updateCp({ yMm: v })}
                    className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[9px] text-[#9ca3af]">Z</span>
                  <StudioNumberInput
                    variant="raw"
                    displayUnit={displayUnit}
                    allowNegative
                    value={cp.zMm}
                    onCommit={(v) => updateCp({ zMm: v })}
                    className="h-6 w-full rounded border border-[#454a54] bg-[#1c1e22] px-1 font-mono"
                  />
                </label>
              </div>
            </div>
          );
        })}
      </div>

      {!subItemId && templateSaveOpen && (
        <StudioTemplatePickerDialog
          open={templateSaveOpen}
          onOpenChange={setTemplateSaveOpen}
          category="PARAMETRIC_ASSEMBLY"
          initialMode="save"
          currentPayload={{ studioRow: stripSceneDisplayState(activeRow) }}
          onApply={(snapshot) => {
            applyTemplateSnapshot({ rowId: activeRow.studioRowId }, snapshot);
            setTemplateSaveOpen(false);
          }}
        />
      )}
    </div>
  );
}
