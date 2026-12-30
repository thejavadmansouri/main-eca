"use client";

import * as React from "react";
import {
  buildKardoSampleRow,
  type CompositeProjectSubItem,
  type CompositeSnapMode,
  type StudioCompositeProjectSpec,
} from "@warehouse-os/wood-engine";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUpToLine,
  Copy,
  Layers,
  Magnet,
  Plus,
  RotateCcw,
  RotateCw,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { createPresetRow } from "./studio-presets";
import { StudioNumberInput } from "./StudioNumberInput";
import { InspectorParametricAssemblyTab } from "./InspectorParametricAssemblyTab";
import { useStudioStore } from "./studio-store";

type SubItemPresetChoice =
  | "coffee_bar_parametric"
  | "island_parametric"
  | "col_rect_filleted_r400_semi"
  | "col_customer_6stave"
  | "coffee_bar_concave"
  | "door_shaker"
  | "trim_crown_three_step"
  | "accessory_shelf"
  | "accessory_stemware";

const SUBITEM_PRESET_OPTIONS: ReadonlyArray<{
  value: SubItemPresetChoice;
  labelFa: string;
}> = [
  { value: "coffee_bar_parametric", labelFa: "بدنه کافی‌بار پارامتریک (KS11)" },
  { value: "island_parametric", labelFa: "بدنه جزیره پارامتریک (KS13)" },
  { value: "col_rect_filleted_r400_semi", labelFa: "ستون نیم‌دایره R400" },
  { value: "col_customer_6stave", labelFa: "ستون ۶ لته سفارشی" },
  { value: "coffee_bar_concave", labelFa: "قوس / هلال ۵+۳" },
  { value: "door_shaker", labelFa: "پنل / درب شیکر" },
  { value: "trim_crown_three_step", labelFa: "تاج سه‌پله خطی" },
  { value: "accessory_shelf", labelFa: "شلف / طبقه مستقل" },
  { value: "accessory_stemware", labelFa: "جاگیلاسی معلق" },
];

const SUB_KIND_LABELS: Record<string, string> = {
  FLAT_PANEL: "پنل تخت",
  COLUMN: "ستون",
  CURVE_ARCH: "قوس / هلال",
  PARAMETRIC_ASSEMBLY: "یونیت پارامتریک",
  LINEAR_TRIM: "تاج / پاخور",
  ACCESSORY: "اکسسوری",
};

function buildSubItemFromChoice(choice: SubItemPresetChoice): CompositeProjectSubItem {
  const id = `sub-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
  if (choice === "coffee_bar_parametric") {
    const row = buildKardoSampleRow("KS11", id);
    return {
      subItemId: id,
      label: "بدنه کافی‌بار",
      kind: "PARAMETRIC_ASSEMBLY",
      spec: row.spec,
      transform3D: { xMm: 0, yMm: 0, zMm: 0, rotYDeg: 0 },
    };
  }
  if (choice === "island_parametric") {
    const row = buildKardoSampleRow("KS13", id);
    return {
      subItemId: id,
      label: "بدنه جزیره",
      kind: "PARAMETRIC_ASSEMBLY",
      spec: row.spec,
      transform3D: { xMm: 0, yMm: 0, zMm: 0, rotYDeg: 0 },
    };
  }
  if (choice === "accessory_shelf") {
    return {
      subItemId: id,
      label: "شلف مستقل",
      kind: "ACCESSORY",
      spec: {
        id,
        kind: "SHELF",
        mode: "INDEPENDENT_PART",
        widthMm: 800,
        depthMm: 260,
        heightMm: 25,
      },
      transform3D: { xMm: 0, yMm: 1450, zMm: 0, rotYDeg: 0 },
    };
  }
  if (choice === "accessory_stemware") {
    return {
      subItemId: id,
      label: "جاگیلاسی",
      kind: "ACCESSORY",
      spec: {
        id,
        kind: "STEMWARE_RACK",
        mode: "HARDWARE_ACCESSORY",
        widthMm: 360,
        depthMm: 240,
        heightMm: 32,
        railCount: 3,
      },
      transform3D: { xMm: 0, yMm: 1400, zMm: 0, rotYDeg: 0 },
    };
  }
  const presetRow = createPresetRow(choice, { rowId: id, thicknessMm: 18 });
  return {
    subItemId: id,
    label: presetRow.label ?? choice,
    kind: presetRow.kind as CompositeProjectSubItem["kind"],
    spec: presetRow.spec,
    transform3D: { xMm: 0, yMm: 0, zMm: 0, rotYDeg: 0 },
  };
}

const SNAP_ACTIONS: ReadonlyArray<{
  mode: CompositeSnapMode;
  labelFa: string;
  icon: React.ReactNode;
}> = [
  { mode: "ATTACH_RIGHT", labelFa: "چسباندن راست", icon: <ArrowRight className="size-3" /> },
  { mode: "ATTACH_LEFT", labelFa: "چسباندن چپ", icon: <ArrowLeft className="size-3" /> },
  { mode: "ATTACH_FRONT", labelFa: "چسباندن جلو", icon: <ArrowDownToLine className="size-3" /> },
  { mode: "ATTACH_BACK", labelFa: "چسباندن پشت", icon: <ArrowUpToLine className="size-3" /> },
  { mode: "STACK_ON_TOP", labelFa: "روی هم", icon: <Layers className="size-3" /> },
  { mode: "ALIGN_BOTTOM", labelFa: "هم‌تراز کف", icon: <ArrowDownToLine className="size-3" /> },
  { mode: "ALIGN_TOP", labelFa: "هم‌تراز سقف", icon: <ArrowUpToLine className="size-3" /> },
  { mode: "TURN_L_90_RIGHT", labelFa: "چرخش L ۹۰° راست", icon: <RotateCw className="size-3" /> },
  { mode: "TURN_L_90_LEFT", labelFa: "چرخش L ۹۰° چپ", icon: <RotateCcw className="size-3" /> },
];

export function InspectorCompositeProjectTab(): React.JSX.Element | null {
  const draft = useStudioStore((s) => s.draft);
  const activeRowId = useStudioStore((s) => s.activeRowId);
  const activeSubItemId = useStudioStore((s) => s.activeSubItemId);
  const setActiveSubItem = useStudioStore((s) => s.setActiveSubItem);
  const updateCompositeSubItemTransform3D = useStudioStore(
    (s) => s.updateCompositeSubItemTransform3D,
  );
  const updateCompositeSubItemSpec = useStudioStore((s) => s.updateCompositeSubItemSpec);
  const addCompositeSubItem = useStudioStore((s) => s.addCompositeSubItem);
  const removeCompositeSubItem = useStudioStore((s) => s.removeCompositeSubItem);
  const duplicateCompositeSubItem = useStudioStore((s) => s.duplicateCompositeSubItem);
  const snapCompositeSubItem = useStudioStore((s) => s.snapCompositeSubItem);

  const activeRow = React.useMemo(
    () => draft.rows.find((r) => r.studioRowId === activeRowId) ?? draft.rows[0],
    [draft.rows, activeRowId],
  );

  const [presetToAdd, setPresetToAdd] = React.useState<SubItemPresetChoice>("coffee_bar_parametric");
  const [snapTargetId, setSnapTargetId] = React.useState<string>("");
  const [snapAnchorId, setSnapAnchorId] = React.useState<string>("");

  const subItems = React.useMemo(
    () =>
      activeRow?.kind === "COMPOSITE_PROJECT"
        ? ((activeRow.spec as StudioCompositeProjectSpec)?.subItems ?? [])
        : [],
    [activeRow],
  );

  React.useEffect(() => {
    if (subItems.length >= 2) {
      if (!snapTargetId || !subItems.some((s) => s.subItemId === snapTargetId)) {
        const preferred =
          activeSubItemId && subItems.some((s) => s.subItemId === activeSubItemId)
            ? activeSubItemId
            : subItems[1]!.subItemId;
        setSnapTargetId(preferred);
      }
      if (!snapAnchorId || !subItems.some((s) => s.subItemId === snapAnchorId) || snapAnchorId === snapTargetId) {
        const fallbackAnchor =
          subItems.find((s) => s.subItemId !== (snapTargetId || subItems[1]!.subItemId))
            ?.subItemId ?? subItems[0]!.subItemId;
        setSnapAnchorId(fallbackAnchor);
      }
    }
  }, [subItems, activeSubItemId, snapTargetId, snapAnchorId]);

  if (!activeRow || activeRow.kind !== "COMPOSITE_PROJECT") return null;

  const rowId = activeRow.studioRowId;

  return (
    <div dir="rtl" data-testid="composite-project-inspector" className="space-y-2.5 text-[11px]">
      {/* Add Sub-Item Bar */}
      <div className="space-y-1.5 rounded-[2px] border border-[#3c3e45] bg-[#18191c] p-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-[#d9dde4]">
            اجزای پروژه ترکیبی ({subItems.length})
          </span>
        </div>
        <div className="flex items-center gap-1">
          <select
            aria-label="نوع زیربخش جدید"
            data-testid="composite-add-subitem-select"
            value={presetToAdd}
            onChange={(e) => setPresetToAdd(e.target.value as SubItemPresetChoice)}
            className="h-7 min-w-0 flex-1 rounded-[2px] border border-[#3c3e45] bg-[#212226] px-1.5 text-[10.5px] text-[#e1e3e8]"
          >
            {SUBITEM_PRESET_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.labelFa}
              </option>
            ))}
          </select>
          <button
            type="button"
            data-testid="composite-add-subitem-btn"
            onClick={() => {
              const newItem = buildSubItemFromChoice(presetToAdd);
              addCompositeSubItem(rowId, newItem);
            }}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-[2px] border border-[#2f7fe0] bg-[#114c86] px-2 text-[10.5px] font-medium text-white hover:bg-[#1a5da0]"
          >
            <Plus className="size-3" />
            <span>افزودن</span>
          </button>
        </div>
      </div>

      {/* Snap & Align Panel */}
      {subItems.length >= 2 && (
        <div
          data-testid="composite-snap-panel"
          className="space-y-1.5 rounded-[2px] border border-[#2dd4bf]/30 bg-[#142024] p-2"
        >
          <div className="flex items-center gap-1.5 font-semibold text-[#5eead4]">
            <Magnet className="size-3.5" />
            <span>چسباندن و هم‌ترازی سریع (Snap)</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[10px]">
            <label className="space-y-0.5">
              <span className="text-[#9ca3af]">بخش متحرک (هدف):</span>
              <select
                data-testid="composite-snap-target"
                value={snapTargetId}
                onChange={(e) => setSnapTargetId(e.target.value)}
                className="h-6 w-full rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] px-1 text-[#e1e3e8]"
              >
                {subItems.map((s) => (
                  <option key={s.subItemId} value={s.subItemId}>
                    {s.label ?? s.subItemId}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-0.5">
              <span className="text-[#9ca3af]">نسبت به بخش (مبنا):</span>
              <select
                data-testid="composite-snap-anchor"
                value={snapAnchorId}
                onChange={(e) => setSnapAnchorId(e.target.value)}
                className="h-6 w-full rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] px-1 text-[#e1e3e8]"
              >
                {subItems.map((s) => (
                  <option key={s.subItemId} value={s.subItemId}>
                    {s.label ?? s.subItemId}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {SNAP_ACTIONS.map((act) => (
              <button
                key={act.mode}
                type="button"
                data-testid={`composite-snap-btn-${act.mode}`}
                disabled={!snapTargetId || !snapAnchorId || snapTargetId === snapAnchorId}
                onClick={() => snapCompositeSubItem(rowId, snapTargetId, snapAnchorId, act.mode)}
                className="inline-flex items-center justify-center gap-1 rounded-[2px] border border-[#3c3e45] bg-[#212226] px-1 py-1 text-[9.5px] text-[#d9dde4] hover:border-[#2dd4bf] hover:text-white disabled:opacity-40"
              >
                {act.icon}
                <span className="truncate">{act.labelFa}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Sub-item Cards */}
      <div className="space-y-1.5">
        {subItems.map((sub) => {
          const isSelected = activeSubItemId === sub.subItemId;
          const curRot = sub.transform3D?.rotYDeg ?? 0;
          return (
            <div
              key={sub.subItemId}
              data-testid={`composite-subitem-editor-${sub.subItemId}`}
              onClick={() => setActiveSubItem(sub.subItemId)}
              className={cn(
                "space-y-1.5 rounded-[2px] border p-2 transition-colors",
                isSelected
                  ? "border-[#2f7fe0] bg-[#1a2230]"
                  : "border-[#3c3e45] bg-[#18191c]",
              )}
            >
              <div className="flex items-center justify-between gap-1">
                <input
                  type="text"
                  aria-label={`نام زیربخش ${sub.subItemId}`}
                  value={sub.label ?? sub.subItemId}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateCompositeSubItemSpec(rowId, sub.subItemId, (prevSub) => ({
                      ...prevSub,
                      label: val.trim() || prevSub.subItemId,
                    }));
                  }}
                  className="min-w-0 flex-1 rounded-[2px] border border-transparent bg-transparent px-1 py-0.5 text-[11px] font-medium text-[#e1e3e8] hover:border-[#3c3e45] focus:border-[#2f7fe0] focus:bg-[#212226] focus:outline-none"
                />
                <Badge
                  variant="outline"
                  className="shrink-0 rounded-[2px] border-[#3c3e45] text-[9px] text-[#9fa5b0]"
                >
                  {SUB_KIND_LABELS[sub.kind] ?? "زیربخش"}
                </Badge>
                <button
                  type="button"
                  title="کپی زیربخش"
                  data-testid={`composite-duplicate-${sub.subItemId}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    duplicateCompositeSubItem(rowId, sub.subItemId);
                  }}
                  className="rounded-[2px] p-0.5 text-[#9fa5b0] hover:bg-[#2a2d35] hover:text-white"
                >
                  <Copy className="size-3" />
                </button>
                <button
                  type="button"
                  title="حذف زیربخش"
                  data-testid={`composite-delete-${sub.subItemId}`}
                  disabled={subItems.length <= 1}
                  onClick={(e) => {
                    e.stopPropagation();
                    removeCompositeSubItem(rowId, sub.subItemId);
                  }}
                  className="rounded-[2px] p-0.5 text-rose-400 hover:bg-rose-950/50 disabled:opacity-30"
                >
                  <Trash2 className="size-3" />
                </button>
              </div>

              <div className="grid grid-cols-4 gap-1 text-[10px]">
                {(
                  [
                    ["xMm", "X (mm)"],
                    ["yMm", "Y (mm)"],
                    ["zMm", "Z (mm)"],
                    ["rotYDeg", "RotY°"],
                  ] as const
                ).map(([field, label]) => (
                  <label key={field} className="space-y-0.5">
                    <span className="text-[#8d939e]">{label}</span>
                    <StudioNumberInput
                      variant="raw"
                      allowNegative
                      aria-label={`${sub.subItemId} ${field}`}
                      data-testid={`composite-transform-${sub.subItemId}-${field}`}
                      value={sub.transform3D?.[field] ?? 0}
                      onCommit={(v) =>
                        updateCompositeSubItemTransform3D(rowId, sub.subItemId, { [field]: v })
                      }
                      className="h-6 w-full rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] px-1 font-mono text-[10.5px] text-[#e1e3e8]"
                    />
                  </label>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1 pt-0.5 text-[9.5px]">
                <span className="text-[#8d939e]">چرخش سریع:</span>
                {([-90, 45, 90] as const).map((delta) => (
                  <button
                    key={delta}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateCompositeSubItemTransform3D(rowId, sub.subItemId, {
                        rotYDeg: ((curRot + delta + 360) % 360),
                      });
                    }}
                    className="rounded-[2px] border border-[#3c3e45] bg-[#212226] px-1.5 py-0.5 font-mono text-[#d9dde4] hover:border-[#2f7fe0]"
                  >
                    {delta > 0 ? `+${delta}°` : `${delta}°`}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    updateCompositeSubItemTransform3D(rowId, sub.subItemId, { rotYDeg: 0 });
                  }}
                  className="rounded-[2px] border border-[#3c3e45] bg-[#212226] px-1.5 py-0.5 font-mono text-[#9fa5b0] hover:text-white"
                >
                  0°
                </button>
              </div>
            </div>
          );
        })}
      </div>
      {subItems.some(sub => sub.subItemId === activeSubItemId && sub.kind === "PARAMETRIC_ASSEMBLY" && sub.spec.furnitureConfig) && activeSubItemId && (
        <details key={activeSubItemId} className="space-y-2">
          <summary className="cursor-pointer text-[#7dd3fc]">ویرایش اجزای یونیت انتخاب‌شده</summary>
          <InspectorParametricAssemblyTab subItemId={activeSubItemId} />
        </details>
      )}
    </div>
  );
}
