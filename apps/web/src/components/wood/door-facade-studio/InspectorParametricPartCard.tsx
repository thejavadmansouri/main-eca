"use client";

import * as React from "react";
import type {
  ParametricAssemblySpec,
  ParametricPart,
} from "@warehouse-os/wood-engine";
import { findStandardColor, isValidHex } from "@/lib/ral-colors";
import { Box, Lock, RotateCcw, Unlock } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatMmForUnit } from "./shorthand-parser";
import { MaterialPicker } from "./MaterialPicker";
import {
  isParametricFacePopulated,
  PARAMETRIC_FACE_KEYS,
  resolveParametricFaceKey,
} from "./scene-part-labels";
import { StudioNumberInput } from "./StudioNumberInput";
import {
  isPartOrLayerLocked,
  parseSubPartFaceAddress,
  useStudioStore,
} from "./studio-store";

const SEMANTIC_ROLE_FA: Record<string, string> = {
  SIDE_LEFT: "دیواره چپ",
  SIDE_RIGHT: "دیواره راست",
  TOP: "صفحه بالا / سقف",
  BOTTOM: "صفحه پایین / کف",
  BACK: "پشت‌کار",
  SHELF: "طبقه",
  FLOATING_SHELF: "شلف شناور",
  DIVIDER: "جداکننده عمودی",
  DOOR: "درب",
  GLASS_INFILL: "شیشه / ویترین",
  DRAWER_FRONT: "پیشانی کشو",
  DRAWER_SIDE_LEFT: "بدنه چپ کشو",
  DRAWER_SIDE_RIGHT: "بدنه راست کشو",
  DRAWER_BACK: "پشت کشو",
  DRAWER_BOTTOM: "کف کشو",
  DRAWER_BOX: "جعبه کشو",
  PLINTH: "پاخور",
  COUNTERTOP: "صفحه رویی",
  ARCH_FACIA: "پیشانی قوس",
  COLUMN_STAVE: "لت ستون",
  WATERFALL: "دیواره آبشاری",
  STEMWARE_RACK: "جاگیلاسی",
  CUSTOM: "قطعه سفارشی",
};

const QUICK_FINISH_SWATCHES: ReadonlyArray<{
  slug: string;
  value: string;
  labelFa: string;
  fallbackHex: string;
}> = [
  { slug: "ral-9016", value: "RAL 9016", labelFa: "سفید ترافیکی (RAL 9016)", fallbackHex: "#f1f0ea" },
  { slug: "ral-9003", value: "RAL 9003", labelFa: "سفید خالص (RAL 9003)", fallbackHex: "#ecece7" },
  { slug: "ral-9001", value: "RAL 9001", labelFa: "کرم شیری (RAL 9001)", fallbackHex: "#e9e0d2" },
  { slug: "ral-7035", value: "RAL 7035", labelFa: "طوسی روشن (RAL 7035)", fallbackHex: "#c5c7c4" },
  { slug: "ral-7016", value: "RAL 7016", labelFa: "نوک‌مدادی (RAL 7016)", fallbackHex: "#383e42" },
  { slug: "ral-9005", value: "RAL 9005", labelFa: "مشکی جت (RAL 9005)", fallbackHex: "#111316" },
  { slug: "walnut", value: "walnut", labelFa: "چوب گردو (Walnut)", fallbackHex: "#6b4423" },
];

function resolveFinishHex(finish?: string | null): string {
  const f = finish?.trim() ?? "";
  if (isValidHex(f)) return f;
  const matched = findStandardColor(f);
  if (matched?.hex) return matched.hex;
  if (f.toLowerCase().includes("walnut")) return "#6b4423";
  return "#d6b88d";
}

function getGrainOption(part: ParametricPart): "NONE" | "LENGTHWISE" | "WIDTHWISE" {
  return part.grainDirection ?? "NONE";
}

export function InspectorParametricPartCard({ onOpenFace }: { onOpenFace?: () => void } = {}): React.JSX.Element {
  const draft = useStudioStore((s) => s.draft);
  const compiledPlan = useStudioStore((s) => s.compiledPlan);
  const activeRowId = useStudioStore((s) => s.activeRowId);
  const activeFaceId = useStudioStore((s) => s.activeFaceId);
  const displayUnit = useStudioStore((s) => s.displayUnit);
  const setActiveFace = useStudioStore((s) => s.setActiveFace);
  const setActiveInspectorTab = useStudioStore((s) => s.setActiveInspectorTab);
  const updateParametricPart = useStudioStore((s) => s.updateParametricPart);
  const resetParametricPartOverride = useStudioStore((s) => s.resetParametricPartOverride);
  const resetAllParametricPartOverrides = useStudioStore(
    (s) => s.resetAllParametricPartOverrides,
  );
  const togglePartLock = useStudioStore((s) => s.togglePartLock);

  const activeRow = React.useMemo(
    () => draft.rows.find((r) => r.studioRowId === activeRowId) ?? draft.rows[0],
    [draft.rows, activeRowId],
  );

  const asm =
    activeRow?.kind === "PARAMETRIC_ASSEMBLY"
      ? (activeRow.spec as unknown as ParametricAssemblySpec)
      : null;

  const parts = React.useMemo(() => asm?.parts ?? [], [asm]);
  const selectedPartId = React.useMemo(() => {
    const addr = parseSubPartFaceAddress(activeFaceId);
    return addr.partId;
  }, [activeFaceId]);

  const part = React.useMemo(
    () => (selectedPartId ? parts.find((p) => p.partId === selectedPartId) : undefined),
    [parts, selectedPartId],
  );

  const [finishDraft, setFinishDraft] = React.useState("");
  React.useEffect(() => {
    setFinishDraft(part?.finish ?? asm?.finish ?? "");
  }, [part?.partId, part?.finish, asm?.finish]);

  if (!activeRow || !asm) {
    return (
      <div className="text-[11px] text-[#9ca3af]">
        برای ویرایش تک‌قطعه، یک ردیف مجموعه پارامتریک را انتخاب کنید.
      </div>
    );
  }

  const rowId = activeRow.studioRowId;

  const partSelector = (
    <label className="block space-y-1">
      <span className="text-[10.5px] font-medium text-[#b4bac5]">انتخاب قطعه:</span>
      <select
        data-testid="part-editor-select"
        aria-label="انتخاب قطعه برای ویرایش"
        value={part?.partId ?? ""}
        onChange={(e) => {
          const id = e.target.value;
          setActiveFace(id ? `part:${id}:FRONT` : null);
        }}
        className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-2 text-[11px] text-white focus:border-[#38bdf8] focus:outline-none"
      >
        <option value="">— یک قطعه را انتخاب کنید —</option>
        {parts.map((p) => (
          <option key={p.partId} value={p.partId}>
            {p.label || p.partId} ({SEMANTIC_ROLE_FA[p.semanticRole] ?? p.semanticRole})
          </option>
        ))}
      </select>
    </label>
  );

  if (!part) {
    return (
      <div data-testid="part-editor-empty" className="space-y-2 text-[11px]">
        {partSelector}
        <p className="rounded border border-dashed border-[#3a3d45] bg-[#16181c] p-2 text-[#9ca3af]">
          از فهرست بالا یا با کلیک روی قطعه در درخت ساختار پروژه و نمای ۳بعدی، مشخصات آن را تغییر دهید.
        </p>
      </div>
    );
  }

  const isLocked = isPartOrLayerLocked(draft, rowId, part.partId);
  const overrideCount = Object.values(part.overrides ?? {}).filter((o) => o?.isOverridden).length;
  const dimsOverridden = Boolean(
    part.overrides?.widthMm?.isOverridden ||
      part.overrides?.heightMm?.isOverridden ||
      part.overrides?.thicknessMm?.isOverridden,
  );
  const materialOverridden = Boolean(part.overrides?.materialId?.isOverridden);
  const finishOverridden = Boolean(part.overrides?.finish?.isOverridden);
  const grainOverridden = Boolean(part.overrides?.grainDirection?.isOverridden);

  const compiledRow = compiledPlan.rows.find((r) => r.studioRowId === rowId);
  const bomItem = compiledRow?.bomItems.find(
    (b) => b.partKey === part.partKey || b.partId.endsWith(`__${encodeURIComponent(part.partId)}`),
  );

  const effectiveFinish = part.finish ?? asm.finish ?? "";
  const colorHex = resolveFinishHex(effectiveFinish);
  const grain = getGrainOption(part);
  const flags = {
    hiddenInScene: Boolean(part.visibilityFlags?.hiddenInScene),
    exteriorVisible: part.visibilityFlags?.exteriorVisible ?? true,
    concealedStructure: Boolean(part.visibilityFlags?.concealedStructure),
    excludeFromBuild: Boolean(part.visibilityFlags?.excludeFromBuild),
  };

  const commitFinishText = () => {
    const trimmed = finishDraft.trim();
    if (trimmed === (part.finish ?? "")) return;
    if (!trimmed) {
      updateParametricPart(rowId, part.partId, { finish: null });
    } else {
      updateParametricPart(rowId, part.partId, { finish: trimmed });
    }
  };

  const resetDimOverrides = () => {
    for (const k of ["widthMm", "heightMm", "thicknessMm"] as const) {
      if (part.overrides?.[k]?.isOverridden) {
        resetParametricPartOverride(rowId, part.partId, k, "reset");
      }
    }
  };

  const activeFaceKey = resolveParametricFaceKey(parseSubPartFaceAddress(activeFaceId).faceKey);

  return (
    <div data-testid="part-editor-card" className="space-y-3 text-[11px] text-[#f3f4f6]">
      {partSelector}

      {/* Active Face Switcher + Quick Face Canvas Jump */}
      <div className="space-y-1.5 rounded border border-[#323640] bg-[#16181c] p-2">
        <div className="flex items-center justify-between gap-1">
          <span className="text-[10.5px] font-semibold text-[#e5e7eb]">وجه فعال قطعه:</span>
          <button
            type="button"
            data-testid="part-editor-open-face-canvas"
            disabled={!!onOpenFace && isLocked}
            onClick={onOpenFace ?? (() => setActiveInspectorTab("face_canvas"))}
            className="rounded border border-[#38bdf8]/40 bg-[#0284c7]/15 px-1.5 py-0.5 text-[10px] font-medium text-[#7dd3fc] hover:bg-[#0284c7]/30"
          >
            ویرایش بوم / شیار این وجه
          </button>
        </div>
        <div className="grid grid-cols-4 gap-1" role="group" aria-label="وجه‌های قطعه">
          {PARAMETRIC_FACE_KEYS.map((f) => {
            const selected = activeFaceKey === f.key;
            const populated = isParametricFacePopulated(part.faces?.[f.key]);
            return (
              <button
                key={f.key}
                type="button"
                data-testid={`part-editor-face-btn-${f.key}`}
                aria-pressed={selected}
                onClick={() => setActiveFace(`part:${part.partId}:${f.key}`)}
                className={cn(
                  "inline-flex items-center justify-center gap-1 rounded border px-1 py-1 text-[10px] font-medium transition-colors",
                  selected
                    ? "border-[#38bdf8] bg-[#0284c7]/25 text-white"
                    : "border-[#454a54] bg-[#24262b] text-[#c4c9d4] hover:text-white",
                )}
              >
                {populated && (
                  <span className="size-1.5 shrink-0 rounded-full bg-[#38bdf8]" aria-hidden />
                )}
                <span className="truncate">{f.labelFa}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Header meta + override reset */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 rounded border border-[#323640] bg-[#16181c] px-2 py-1.5">
        <div className="flex items-center gap-1.5">
          <Box className="size-3.5 text-amber-300" />
          <span className="font-semibold text-white">
            {SEMANTIC_ROLE_FA[part.semanticRole] ?? part.semanticRole}
          </span>
          {overrideCount > 0 && (
            <span
              data-testid="part-editor-override-count"
              className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-px text-[9.5px] text-amber-200"
            >
              {overrideCount} تغییر دستی
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {overrideCount > 0 && (
            <button
              type="button"
              data-testid="part-editor-reset-all"
              disabled={isLocked}
              onClick={() => resetAllParametricPartOverrides(rowId, part.partId)}
              className="inline-flex items-center gap-1 rounded border border-[#454a54] bg-[#24262b] px-1.5 py-0.5 text-[10px] text-[#e5e7eb] hover:border-amber-400/60 hover:text-white disabled:opacity-40"
            >
              <RotateCcw className="size-2.5" />
              <span>بازگشت همه</span>
            </button>
          )}
          <button
            type="button"
            data-testid="part-editor-lock-toggle"
            onClick={() => togglePartLock(rowId, part.partId, !part.locked)}
            title={part.locked ? "باز کردن قفل قطعه" : "قفل کردن این قطعه"}
            className={cn(
              "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px]",
              part.locked
                ? "border-amber-500/50 bg-amber-500/15 text-amber-200"
                : "border-[#454a54] bg-[#24262b] text-[#c4c9d4] hover:text-white",
            )}
          >
            {part.locked ? <Lock className="size-2.5" /> : <Unlock className="size-2.5" />}
            <span>{part.locked ? "قفل" : "آزاد"}</span>
          </button>
        </div>
      </div>

      {/* Lock Banner */}
      {isLocked && (
        <div
          data-testid="part-editor-lock-banner"
          className="flex items-center justify-between gap-2 rounded border border-amber-500/45 bg-amber-950/35 px-2 py-1.5 text-[10.5px] text-amber-200"
        >
          <span>این قطعه یا ردیف/لایه آن قفل است و ابعاد/متریال آن قابل تغییر نیست.</span>
          {part.locked && (
            <button
              type="button"
              data-testid="part-editor-unlock-btn"
              onClick={() => togglePartLock(rowId, part.partId, false)}
              className="shrink-0 rounded border border-amber-400/60 bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-100 hover:bg-amber-500/30"
            >
              باز کردن قفل
            </button>
          )}
        </div>
      )}

      {/* Dimensions */}
      <div className="space-y-1.5 rounded border border-[#323640] bg-[#16181c] p-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-[#e5e7eb]">ابعاد قطعه ({displayUnit})</span>
          {dimsOverridden && (
            <button
              type="button"
              data-testid="part-editor-reset-dims"
              disabled={isLocked}
              onClick={resetDimOverrides}
              className="inline-flex items-center gap-0.5 text-[10px] text-amber-300 hover:underline disabled:opacity-40"
            >
              <RotateCcw className="size-2.5" />
              <span>بازگشت ابعاد</span>
            </button>
          )}
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <label className="space-y-0.5">
            <span className="text-[10px] text-[#9ca3af]">طول / عرض</span>
            <StudioNumberInput
              variant="raw"
              data-testid="part-editor-width"
              aria-label="طول یا عرض قطعه"
              displayUnit={displayUnit}
              minExclusive={0}
              disabled={isLocked}
              value={part.dimsMm.widthMm}
              onCommit={(mm) =>
                updateParametricPart(rowId, part.partId, { dimsMm: { widthMm: mm } })
              }
              className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 font-mono text-[11px] text-white disabled:opacity-50"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-[#9ca3af]">ارتفاع / عمق</span>
            <StudioNumberInput
              variant="raw"
              data-testid="part-editor-height"
              aria-label="ارتفاع یا عمق قطعه"
              displayUnit={displayUnit}
              minExclusive={0}
              disabled={isLocked}
              value={part.dimsMm.heightMm}
              onCommit={(mm) =>
                updateParametricPart(rowId, part.partId, { dimsMm: { heightMm: mm } })
              }
              className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 font-mono text-[11px] text-white disabled:opacity-50"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-[#9ca3af]">ضخامت</span>
            <StudioNumberInput
              variant="raw"
              data-testid="part-editor-thickness"
              aria-label="ضخامت قطعه"
              displayUnit={displayUnit}
              minExclusive={0}
              disabled={isLocked}
              value={part.dimsMm.thicknessMm}
              onCommit={(mm) =>
                updateParametricPart(rowId, part.partId, { dimsMm: { thicknessMm: mm } })
              }
              className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 font-mono text-[11px] text-white disabled:opacity-50"
            />
          </label>
        </div>

        <div
          data-testid="part-editor-bom-dims"
          className="flex items-center justify-between border-t border-[#2a2d34] pt-1 text-[10px] text-[#9ca3af]"
        >
          <span>برش BOM:</span>
          <span className="font-mono text-emerald-300">
            {flags.excludeFromBuild
              ? "حذف‌شده از لیست برش"
              : bomItem
                ? `${formatMmForUnit(bomItem.cutDims.widthMm, displayUnit)} × ${formatMmForUnit(bomItem.cutDims.heightMm, displayUnit)} ${displayUnit} (ضخامت ${bomItem.thicknessMm}mm)`
                : "—"}
          </span>
        </div>
      </div>

      {/* Material */}
      <div className="space-y-1 rounded border border-[#323640] bg-[#16181c] p-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-[#e5e7eb]">متریال قطعه</span>
          {materialOverridden && (
            <button
              type="button"
              data-testid="part-editor-reset-material"
              disabled={isLocked}
              onClick={() => resetParametricPartOverride(rowId, part.partId, "materialId", "reset")}
              className="inline-flex items-center gap-0.5 text-[10px] text-amber-300 hover:underline disabled:opacity-40"
            >
              <RotateCcw className="size-2.5" />
              <span>بازگشت متریال</span>
            </button>
          )}
        </div>
        <MaterialPicker
          data-testid="part-editor-material"
          label="ورق این قطعه"
          valueMaterialId={part.materialId ?? asm.materialId}
          valueMaterialType={part.materialType ?? asm.materialType}
          requiredThicknessMm={part.dimsMm.thicknessMm}
          disabled={isLocked}
          onChange={(profile) =>
            updateParametricPart(rowId, part.partId, {
              materialId: profile.id,
              materialType: profile.nameFa,
            })
          }
        />
      </div>

      {/* Color / Finish */}
      <div className="space-y-1.5 rounded border border-[#323640] bg-[#16181c] p-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-[#e5e7eb]">رنگ و روکش</span>
          {finishOverridden && (
            <button
              type="button"
              data-testid="part-editor-reset-finish"
              disabled={isLocked}
              onClick={() => resetParametricPartOverride(rowId, part.partId, "finish", "reset")}
              className="inline-flex items-center gap-0.5 text-[10px] text-amber-300 hover:underline disabled:opacity-40"
            >
              <RotateCcw className="size-2.5" />
              <span>بازگشت رنگ</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {QUICK_FINISH_SWATCHES.map((sw) => {
            const matched = findStandardColor(sw.value);
            const hex = matched?.hex ?? sw.fallbackHex;
            const active = effectiveFinish.trim().toUpperCase() === sw.value.toUpperCase();
            return (
              <button
                key={sw.slug}
                type="button"
                data-testid={`part-editor-swatch-${sw.slug}`}
                aria-label={sw.labelFa}
                title={sw.labelFa}
                disabled={isLocked}
                onClick={() => updateParametricPart(rowId, part.partId, { finish: sw.value })}
                style={{ backgroundColor: hex }}
                className={cn(
                  "size-5 rounded-full border transition-transform hover:scale-110 disabled:opacity-40",
                  active ? "ring-2 ring-[#38bdf8] border-white" : "border-[#6b7280]",
                )}
              />
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          <input
            type="color"
            data-testid="part-editor-color-picker"
            aria-label="انتخاب رنگ دلخواه"
            disabled={isLocked}
            value={colorHex}
            onChange={(e) =>
              updateParametricPart(rowId, part.partId, { finish: e.target.value })
            }
            className="h-7 w-9 cursor-pointer rounded border border-[#454a54] bg-[#24262b] p-0.5 disabled:opacity-40"
          />
          <input
            type="text"
            dir="ltr"
            data-testid="part-editor-finish-input"
            aria-label="کد رنگ یا روکش قطعه"
            placeholder="RAL 9016 / #hex / روکش"
            disabled={isLocked}
            value={finishDraft}
            onChange={(e) => setFinishDraft(e.target.value)}
            onBlur={commitFinishText}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitFinishText();
              }
            }}
            className="h-7 min-w-0 flex-1 rounded border border-[#454a54] bg-[#24262b] px-2 font-mono text-[11px] text-white placeholder:text-[#6b7280] focus:border-[#38bdf8] focus:outline-none disabled:opacity-50"
          />
        </div>
      </div>

      {/* Grain Direction */}
      <div className="space-y-1.5 rounded border border-[#323640] bg-[#16181c] p-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-[#e5e7eb]">راه چوب / الیاف</span>
          {grainOverridden && (
            <button
              type="button"
              data-testid="part-editor-reset-grain"
              disabled={isLocked}
              onClick={() =>
                resetParametricPartOverride(rowId, part.partId, "grainDirection", "reset")
              }
              className="inline-flex items-center gap-0.5 text-[10px] text-amber-300 hover:underline disabled:opacity-40"
            >
              <RotateCcw className="size-2.5" />
              <span>بازگشت راه</span>
            </button>
          )}
        </div>
        <div className="grid grid-cols-3 gap-1" role="group" aria-label="جهت راه چوب">
          {(
            [
              { id: "NONE", label: "بدون راه" },
              { id: "LENGTHWISE", label: "طولی" },
              { id: "WIDTHWISE", label: "عرضی" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              data-testid={`part-editor-grain-${opt.id}`}
              aria-pressed={grain === opt.id}
              disabled={isLocked}
              onClick={() =>
                updateParametricPart(rowId, part.partId, { grainDirection: opt.id })
              }
              className={cn(
                "rounded border py-1 text-[10.5px] font-medium transition-colors disabled:opacity-40",
                grain === opt.id
                  ? "border-[#38bdf8] bg-[#0284c7]/25 text-white"
                  : "border-[#454a54] bg-[#24262b] text-[#c4c9d4] hover:text-white",
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Visibility & Build Flags */}
      <div className="space-y-1.5 rounded border border-[#323640] bg-[#16181c] p-2">
        <div className="font-semibold text-[#e5e7eb]">وضعیت نمایش و ساخت</div>
        <div className="grid grid-cols-1 gap-1.5 text-[10.5px] text-[#d1d5db]">
          <label className="inline-flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              data-testid="part-editor-flag-hidden"
              checked={flags.hiddenInScene}
              onChange={(e) =>
                updateParametricPart(rowId, part.partId, {
                  visibilityFlags: { hiddenInScene: e.target.checked },
                })
              }
              className="accent-[#38bdf8]"
            />
            <span>مخفی در نمای ۲D/۳D (فقط نمایشی)</span>
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              data-testid="part-editor-flag-exterior"
              checked={flags.exteriorVisible}
              disabled={isLocked}
              onChange={(e) =>
                updateParametricPart(rowId, part.partId, {
                  visibilityFlags: { exteriorVisible: e.target.checked },
                })
              }
              className="accent-[#2dd4bf]"
            />
            <span>نمایان بیرونی</span>
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              data-testid="part-editor-flag-concealed"
              checked={flags.concealedStructure}
              disabled={isLocked}
              onChange={(e) =>
                updateParametricPart(rowId, part.partId, {
                  visibilityFlags: { concealedStructure: e.target.checked },
                })
              }
              className="accent-amber-400"
            />
            <span>سازه مخفی (زیرساخت)</span>
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              data-testid="part-editor-flag-exclude"
              checked={flags.excludeFromBuild}
              disabled={isLocked}
              onChange={(e) =>
                updateParametricPart(rowId, part.partId, {
                  visibilityFlags: { excludeFromBuild: e.target.checked },
                })
              }
              className="accent-rose-400"
            />
            <span>حذف از ساخت (فقط نمایشی)</span>
          </label>
        </div>
      </div>
    </div>
  );
}
