"use client";

import * as React from "react";
import {
  createDefaultDesignLayers,
  type DesignLayer,
  type ParametricAssemblySpec,
  type PartVisibilityFlags,
} from "@warehouse-os/wood-engine";
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Layers,
  Lock,
  Pencil,
  Plus,
  Trash2,
  Unlock,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { CAD_THEME } from "./cad-theme";
import { useStudioStore } from "./studio-store";

export function DesignLayersPanel(): React.JSX.Element {
  const draft = useStudioStore((s) => s.draft);
  const activeRowId = useStudioStore((s) => s.activeRowId);
  const lockBlockedMessage = useStudioStore((s) => s.lockBlockedMessage);
  const clearLockBlockedMessage = useStudioStore((s) => s.clearLockBlockedMessage);
  const addDesignLayer = useStudioStore((s) => s.addDesignLayer);
  const renameDesignLayer = useStudioStore((s) => s.renameDesignLayer);
  const reorderDesignLayer = useStudioStore((s) => s.reorderDesignLayer);
  const deleteDesignLayer = useStudioStore((s) => s.deleteDesignLayer);
  const updateDesignLayerFlags = useStudioStore((s) => s.updateDesignLayerFlags);
  const toggleDesignLayerVisible = useStudioStore((s) => s.toggleDesignLayerVisible);
  const assignPartToLayer = useStudioStore((s) => s.assignPartToLayer);
  const togglePartLock = useStudioStore((s) => s.togglePartLock);
  const updateParametricAssembly = useStudioStore((s) => s.updateParametricAssembly);

  const activeRow = React.useMemo(
    () => draft.rows.find((r) => r.studioRowId === activeRowId) ?? draft.rows[0],
    [draft.rows, activeRowId],
  );
  const targetRowId = activeRow?.kind === "PARAMETRIC_ASSEMBLY" ? activeRow.studioRowId : null;

  const layers: DesignLayer[] = React.useMemo(() => {
    if (activeRow?.kind === "PARAMETRIC_ASSEMBLY") {
      const asm = activeRow.spec as unknown as ParametricAssemblySpec;
      const list = Array.isArray(asm?.layers) && asm.layers.length > 0
        ? asm.layers
        : createDefaultDesignLayers();
      return [...list].sort((a, b) => a.sortOrder - b.sortOrder);
    }
    const list = Array.isArray(draft.layers) && draft.layers.length > 0
      ? draft.layers
      : createDefaultDesignLayers();
    return [...list].sort((a, b) => a.sortOrder - b.sortOrder);
  }, [activeRow, draft.layers]);

  const partSummaryByLayer = React.useMemo(() => {
    const map = new Map<
      string,
      {
        count: number;
        parts: Array<{ partId: string; label: string; locked: boolean }>;
        exteriorVisible: boolean;
        concealedStructure: boolean;
        excludeFromBuild: boolean;
      }
    >();
    if (activeRow?.kind === "PARAMETRIC_ASSEMBLY") {
      const asm = activeRow.spec as unknown as ParametricAssemblySpec;
      for (const p of asm?.parts ?? []) {
        const lid = p.layerId ?? "layer-structure";
        const cur = map.get(lid) ?? {
          count: 0,
          parts: [],
          exteriorVisible: true,
          concealedStructure: false,
          excludeFromBuild: false,
        };
        cur.parts.push({
          partId: p.partId,
          label: p.label || p.partId,
          locked: Boolean(p.locked),
        });
        map.set(lid, {
          count: cur.count + 1,
          parts: cur.parts,
          exteriorVisible: cur.exteriorVisible && (p.visibilityFlags?.exteriorVisible ?? true),
          concealedStructure: cur.concealedStructure || Boolean(p.visibilityFlags?.concealedStructure),
          excludeFromBuild: cur.excludeFromBuild || Boolean(p.visibilityFlags?.excludeFromBuild),
        });
      }
    }
    return map;
  }, [activeRow]);

  const updateLayerPartsVisibility = (layerId: string, patch: Partial<PartVisibilityFlags>) => {
    if (!targetRowId) return;
    updateParametricAssembly(targetRowId, (asm) => ({
      ...asm,
      parts: (asm.parts ?? []).map((p) =>
        p.layerId === layerId
          ? {
              ...p,
              visibilityFlags: {
                hiddenInScene: p.visibilityFlags?.hiddenInScene ?? false,
                exteriorVisible: p.visibilityFlags?.exteriorVisible ?? true,
                concealedStructure: p.visibilityFlags?.concealedStructure ?? false,
                excludeFromBuild: p.visibilityFlags?.excludeFromBuild ?? false,
                ...patch,
              },
            }
          : p,
      ),
    }));
  };

  const [newLayerName, setNewLayerName] = React.useState("");
  const [editingLayerId, setEditingLayerId] = React.useState<string | null>(null);
  const [renameDraft, setRenameDraft] = React.useState("");
  const [deletingLayerId, setDeletingLayerId] = React.useState<string | null>(null);
  const [reassignTargetId, setReassignTargetId] = React.useState<string>("");
  const [layerError, setLayerError] = React.useState<string | null>(null);

  const handleAddLayer = (e: React.FormEvent) => {
    e.preventDefault();
    const nameFa = newLayerName.trim();
    if (!nameFa) return;
    const maxOrder = layers.reduce((m, l) => Math.max(m, l.sortOrder), 0);
    const layer: DesignLayer = {
      layerId: `layer-custom-${Date.now().toString(36)}`,
      kind: "CUSTOM",
      nameFa,
      visible: true,
      locked: false,
      sortOrder: maxOrder + 1,
      builtIn: false,
    };
    addDesignLayer(layer, targetRowId);
    setNewLayerName("");
  };

  return (
    <div
      dir="rtl"
      data-testid="design-layers-panel"
      className="flex h-full flex-col gap-2 overflow-auto bg-[#212328] p-2.5 text-xs text-[#f3f4f6]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3a3d45] pb-2">
        <div className="flex items-center gap-1.5">
          <Layers className="size-4 text-[#2dd4bf]" />
          <span className="font-semibold text-white">مدیریت لایه‌های طراحی</span>
          <span className="text-[10.5px] text-[#9ca3af]">
            (مخفی‌سازی لایه فقط نمای ۲D/۳D را پنهان می‌کند و BOM/برش‌لیست دست‌نخورده می‌ماند)
          </span>
        </div>

        <form onSubmit={handleAddLayer} className="flex items-center gap-1.5">
          <input
            type="text"
            data-testid="new-layer-name-input"
            value={newLayerName}
            onChange={(e) => setNewLayerName(e.target.value)}
            placeholder="نام لایه جدید..."
            className="h-7 w-40 rounded border border-[#454a54] bg-[#1c1e22] px-2 text-xs text-white focus:border-[#38bdf8] focus:outline-none"
          />
          <button
            type="submit"
            data-testid="add-layer-btn"
            className="inline-flex h-7 items-center gap-1 rounded bg-[#0f766e] px-2.5 text-[11px] font-medium text-white hover:bg-[#0d9488]"
          >
            <Plus className="size-3.5" />
            <span>افزودن لایه</span>
          </button>
        </form>
      </div>

      {lockBlockedMessage && (
        <div
          data-testid="lock-blocked-banner"
          role="alert"
          className="flex items-center justify-between gap-2 rounded border border-amber-500/50 bg-amber-950/40 px-2.5 py-1.5 text-[11px] text-amber-200"
        >
          <span>{lockBlockedMessage}</span>
          <button
            type="button"
            onClick={() => clearLockBlockedMessage()}
            className="rounded border border-amber-500/40 px-1.5 py-0.5 text-[10px] hover:bg-amber-500/20"
          >
            بستن
          </button>
        </div>
      )}

      {layerError && (
        <div className="rounded border border-rose-500/40 bg-rose-950/40 px-2.5 py-1 text-[11px] text-rose-200">
          {layerError}
        </div>
      )}

      <div className="space-y-1.5">
        {layers.map((layer, idx) => {
          const summary = partSummaryByLayer.get(layer.layerId) ?? {
            count: 0,
            parts: [],
            exteriorVisible: true,
            concealedStructure: false,
            excludeFromBuild: false,
          };
          const count = summary.count;
          const isEditing = editingLayerId === layer.layerId;
          const isDeleting = deletingLayerId === layer.layerId;
          const isHidden = !layer.visible;

          return (
            <div
              key={layer.layerId}
              data-testid={`design-layer-row-${layer.layerId}`}
              className={cn(
                "space-y-1.5 rounded border px-2.5 py-2",
                layer.locked
                  ? "border-amber-500/40 bg-[#23201b]"
                  : "border-[#3a3d45] bg-[#1c1e22]",
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] text-[#9ca3af]">{idx + 1}</span>
                  {isEditing ? (
                    <input
                      type="text"
                      autoFocus
                      data-testid={`rename-layer-input-${layer.layerId}`}
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          renameDesignLayer(layer.layerId, renameDraft, targetRowId);
                          setEditingLayerId(null);
                        } else if (e.key === "Escape") {
                          setEditingLayerId(null);
                        }
                      }}
                      onBlur={() => {
                        if (renameDraft.trim()) {
                          renameDesignLayer(layer.layerId, renameDraft, targetRowId);
                        }
                        setEditingLayerId(null);
                      }}
                      className="h-6 w-36 rounded border border-[#38bdf8] bg-[#24262b] px-1.5 text-xs text-white"
                    />
                  ) : (
                    <span className="font-semibold text-white">{layer.nameFa}</span>
                  )}
                  <span className="rounded border border-[#40444e] bg-[#2a2d34] px-1.5 py-0.5 text-[10px] text-[#c4c9d4]">
                    {count} قطعه
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    aria-label={isHidden ? "نمایش در صحنه" : "مخفی در صحنه"}
                    data-testid={`layer-hide-btn-${layer.layerId}`}
                    onClick={() => toggleDesignLayerVisible(layer.layerId, isHidden, targetRowId)}
                    className={cn(
                      "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px]",
                      isHidden
                        ? "border-sky-500/50 bg-sky-500/20 text-sky-200"
                        : CAD_THEME.pillIdle,
                    )}
                  >
                    {isHidden ? (
                      <>
                        <EyeOff className="size-3" />
                        <span>مخفی در صحنه</span>
                      </>
                    ) : (
                      <>
                        <Eye className="size-3" />
                        <span>نمایش</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    aria-label={layer.locked ? "بازکردن قفل لایه" : "قفل‌کردن لایه"}
                    data-testid={`layer-lock-btn-${layer.layerId}`}
                    onClick={() =>
                      updateDesignLayerFlags(
                        layer.layerId,
                        { locked: !layer.locked },
                        targetRowId,
                      )
                    }
                    className={cn(
                      "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px]",
                      layer.locked
                        ? "border-amber-500/50 bg-amber-500/20 text-amber-200"
                        : CAD_THEME.pillIdle,
                    )}
                  >
                    {layer.locked ? <Lock className="size-3" /> : <Unlock className="size-3" />}
                    <span>{layer.locked ? "قفل‌شده" : "آزاد"}</span>
                  </button>

                  <button
                    type="button"
                    aria-label="تغییر نام لایه"
                    onClick={() => {
                      setEditingLayerId(layer.layerId);
                      setRenameDraft(layer.nameFa);
                    }}
                    className="rounded border border-[#40444e] p-1 text-[#c4c9d4] hover:text-white"
                  >
                    <Pencil className="size-3" />
                  </button>

                  <button
                    type="button"
                    aria-label="انتقال به بالا"
                    disabled={idx === 0}
                    onClick={() => reorderDesignLayer(layer.layerId, "up", targetRowId)}
                    className="rounded border border-[#40444e] p-1 text-[#c4c9d4] hover:text-white disabled:opacity-40"
                  >
                    <ArrowUp className="size-3" />
                  </button>
                  <button
                    type="button"
                    aria-label="انتقال به پایین"
                    disabled={idx === layers.length - 1}
                    onClick={() => reorderDesignLayer(layer.layerId, "down", targetRowId)}
                    className="rounded border border-[#40444e] p-1 text-[#c4c9d4] hover:text-white disabled:opacity-40"
                  >
                    <ArrowDown className="size-3" />
                  </button>

                  {layers.length > 1 && (
                    <button
                      type="button"
                      aria-label="حذف لایه"
                      data-testid={`layer-delete-btn-${layer.layerId}`}
                      onClick={() => {
                        const fallback = layers.find((l) => l.layerId !== layer.layerId);
                        setDeletingLayerId(layer.layerId);
                        setReassignTargetId(fallback?.layerId ?? "");
                        setLayerError(null);
                      }}
                      className="rounded border border-rose-500/40 p-1 text-rose-300 hover:bg-rose-500/20"
                    >
                      <Trash2 className="size-3" />
                    </button>
                  )}
                </div>
              </div>

              {targetRowId && (
                <>
                  <div className="flex flex-wrap items-center gap-3 text-[10.5px] text-[#c4c9d4]">
                    <label className="inline-flex cursor-pointer items-center gap-1">
                      <input
                        type="checkbox"
                        checked={summary.exteriorVisible}
                        onChange={(e) =>
                          updateLayerPartsVisibility(layer.layerId, {
                            exteriorVisible: e.target.checked,
                          })
                        }
                        className="accent-[#2dd4bf]"
                      />
                      <span>نمایان بیرونی</span>
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-1">
                      <input
                        type="checkbox"
                        checked={summary.concealedStructure}
                        onChange={(e) =>
                          updateLayerPartsVisibility(layer.layerId, {
                            concealedStructure: e.target.checked,
                          })
                        }
                        className="accent-amber-400"
                      />
                      <span>سازه مخفی (زیرساخت)</span>
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-1">
                      <input
                        type="checkbox"
                        checked={summary.excludeFromBuild}
                        onChange={(e) =>
                          updateLayerPartsVisibility(layer.layerId, {
                            excludeFromBuild: e.target.checked,
                          })
                        }
                        className="accent-rose-400"
                      />
                      <span>حذف از ساخت (فقط نمایشی)</span>
                    </label>
                  </div>

                  {summary.parts.length > 0 && (
                    <div
                      data-testid={`layer-parts-list-${layer.layerId}`}
                      className="space-y-1 rounded border border-[#323640] bg-[#16181c] p-1.5"
                    >
                      <div className="text-[10px] text-[#9ca3af]">
                        قطعات این لایه ({summary.parts.length} مورد):
                      </div>
                      <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                        {summary.parts.map((part) => (
                          <div
                            key={part.partId}
                            data-testid={`layer-part-item-${part.partId}`}
                            className="flex items-center justify-between gap-1.5 rounded border border-[#2c3038] bg-[#1e2127] px-2 py-1 text-[10.5px]"
                          >
                            <span className="truncate text-[#e5e7eb]">{part.label}</span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                aria-label={part.locked ? `بازکردن قفل ${part.label}` : `قفل‌کردن ${part.label}`}
                                data-testid={`part-lock-btn-${part.partId}`}
                                onClick={() => togglePartLock(targetRowId, part.partId, !part.locked)}
                                className={cn(
                                  "rounded border p-0.5",
                                  part.locked
                                    ? "border-amber-500/50 bg-amber-500/20 text-amber-200"
                                    : "border-[#40444e] text-[#9ca3af] hover:text-white",
                                )}
                              >
                                {part.locked ? <Lock className="size-2.5" /> : <Unlock className="size-2.5" />}
                              </button>
                              <select
                                aria-label={`انتقال ${part.label} به لایه`}
                                data-testid={`part-layer-select-${part.partId}`}
                                value={layer.layerId}
                                disabled={layer.locked || part.locked}
                                onChange={(e) => {
                                  const ok = assignPartToLayer(targetRowId, part.partId, e.target.value);
                                  if (!ok) {
                                    setLayerError("ابتدا قفل قطعه یا لایه را باز کنید.");
                                  } else {
                                    setLayerError(null);
                                  }
                                }}
                                className="h-5 rounded border border-[#454a54] bg-[#24262b] px-1 text-[10px] text-white disabled:opacity-50"
                              >
                                {layers.map((dest) => (
                                  <option key={dest.layerId} value={dest.layerId}>
                                    {dest.nameFa}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              {isDeleting && (
                <div
                  data-testid={`layer-reassign-box-${layer.layerId}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-rose-500/40 bg-rose-950/30 px-2 py-1.5 text-[11px]"
                >
                  <span>
                    {count > 0
                      ? `این لایه دارای ${count} قطعه است. لایه مقصد انتقال قطعات را انتخاب کنید:`
                      : "حذف این لایه و انتقال قطعات مرتبط به:"}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <select
                      aria-label="لایه مقصد انتقال"
                      value={reassignTargetId}
                      onChange={(e) => setReassignTargetId(e.target.value)}
                      className="h-6 rounded border border-[#454a54] bg-[#24262b] px-1.5 text-[11px] text-white"
                    >
                      {layers
                        .filter((l) => l.layerId !== layer.layerId)
                        .map((l) => (
                          <option key={l.layerId} value={l.layerId}>
                            {l.nameFa}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      data-testid={`confirm-delete-layer-${layer.layerId}`}
                      onClick={() => {
                        const res = deleteDesignLayer(
                          layer.layerId,
                          reassignTargetId,
                          targetRowId,
                        );
                        if (!res.ok) {
                          setLayerError(res.errorFa ?? "خطا در حذف لایه");
                        } else {
                          setDeletingLayerId(null);
                        }
                      }}
                      className="rounded bg-rose-600 px-2 py-0.5 text-[10.5px] font-semibold text-white"
                    >
                      انتقال و حذف
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingLayerId(null)}
                      className="rounded border border-[#454a54] px-2 py-0.5 text-[10.5px]"
                    >
                      انصراف
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
