"use client";

import * as React from "react";
import { boardRef } from "./piece-pair";
import {
  createDefaultDesignLayers,
  type DesignLayer,
  type ParametricAssemblySpec,
  type StudioRow,
} from "@warehouse-os/wood-engine";
import {
  ChevronDown,
  ChevronLeft,
  Eye,
  EyeOff,
  Focus,
  Layers,
  ListTree,
  Lock,
  Search,
  Unlock,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { DesignLayersPanel } from "./DesignLayersPanel";
import { CadTip } from "./StudioTooltip";
import {
  ROW_ISOLATION_PART_KEY,
  deriveFaceIdFrom3DPartKey,
  format3DPartLabelFa,
} from "./scene-part-labels";
import { countHiddenSceneItems, isRowHiddenInScene, isScenePartHidden } from "./scene-visibility";
import { parseSubPartFaceAddress, useStudioStore, type StudioPartRef } from "./studio-store";

const MAX_PARTS_PER_ROW = 200;

const ROW_KIND_FA: Record<string, string> = {
  FLAT_PANEL: "صفحه تخت",
  COLUMN: "ستون",
  CURVE_ARCH: "قوس",
  COMPOSITE_PROJECT: "پروژه ترکیبی",
  PARAMETRIC_ASSEMBLY: "مجموعه پارامتریک",
  LINEAR_TRIM: "تاج / پاخور / زیرچراغی",
};

interface OutlinerPart {
  key: string;
  partId: string | null;
  label: string;
  faceId: string | null;
  /** Own eye state (part/layer), excluding the row eye. */
  ownHidden: boolean;
  locked: boolean;
}

interface OutlinerLayerGroup {
  layer: DesignLayer;
  parts: OutlinerPart[];
}

interface OutlinerRowModel {
  row: StudioRow;
  label: string;
  kindFa: string;
  hidden: boolean;
  locked: boolean;
  /** Parametric assemblies: parts grouped by design layer. */
  layerGroups: OutlinerLayerGroup[] | null;
  /** Other rows: flat list of 3D parts. */
  parts: OutlinerPart[];
}

function matches(text: string, q: string): boolean {
  return text.toLowerCase().includes(q);
}

function iconBtnClass(active: boolean, tone: "eye" | "lock"): string {
  return cn(
    "inline-flex size-5 shrink-0 items-center justify-center rounded-[2px] border transition-colors",
    active
      ? tone === "eye"
        ? "border-[#2f7fe0] bg-[#114c86] text-white"
        : "border-[#d89b38]/50 bg-[#d89b38]/15 text-[#d89b38]"
      : "border-transparent text-[#8d939e] hover:border-[#4a4d55] hover:text-[#e1e3e8]",
  );
}

/**
 * Project outliner (درخت ساختار پروژه): every row and its parts in one tree with
 * eye (scene visibility, display-only) and lock (edit protection), search and isolate.
 * Selection is two-way with the grid, 2D stage and 3D viewer through the studio store.
 */
export function StudioOutliner({ className }: { className?: string }): React.JSX.Element {
  const draft = useStudioStore((s) => s.draft);
  const compiledPlan = useStudioStore((s) => s.compiledPlan);
  const activeRowId = useStudioStore((s) => s.activeRowId);
  const activeFaceId = useStudioStore((s) => s.activeFaceId);
  const sceneIsolation = useStudioStore((s) => s.sceneIsolation);
  const setActiveRow = useStudioStore((s) => s.setActiveRow);
  const setSelectedRows = useStudioStore((s) => s.setSelectedRows);
  const setActiveFace = useStudioStore((s) => s.setActiveFace);
  const setRowHiddenInScene = useStudioStore((s) => s.setRowHiddenInScene);
  const setRowLocked = useStudioStore((s) => s.setRowLocked);
  const toggleScenePartHidden = useStudioStore((s) => s.toggleScenePartHidden);
  const showAllInScene = useStudioStore((s) => s.showAllInScene);
  const setSceneIsolation = useStudioStore((s) => s.setSceneIsolation);
  const togglePartLock = useStudioStore((s) => s.togglePartLock);
  const updateDesignLayerFlags = useStudioStore((s) => s.updateDesignLayerFlags);
  const toggleDesignLayerVisible = useStudioStore((s) => s.toggleDesignLayerVisible);
  const selectedPartPair = useStudioStore((s) => s.selectedPartPair);
  const selectedParts = useStudioStore((s) => s.selectedParts);
  const pairAnchorPart = useStudioStore((s) => s.pairAnchorPart);
  const activeTool = useStudioStore((s) => s.activeTool);
  const selectPartForPairing = useStudioStore((s) => s.selectPartForPairing);

  const [query, setQuery] = React.useState("");
  const [expanded, setExpanded] = React.useState<Record<string, boolean>>({});
  const [advancedLayersOpen, setAdvancedLayersOpen] = React.useState(false);
  const activeRowRef = React.useRef<HTMLDivElement | null>(null);

  const model: OutlinerRowModel[] = React.useMemo(() => {
    const compiledById = new Map(compiledPlan.rows.map((r) => [r.studioRowId, r]));
    return draft.rows.map((row) => {
      const hidden = isRowHiddenInScene(draft, row);
      const base = {
        row,
        label: row.label || row.studioRowId,
        kindFa: ROW_KIND_FA[row.kind] ?? row.kind,
        hidden,
        locked: Boolean(row.locked),
      };
      if (row.kind === "PARAMETRIC_ASSEMBLY") {
        const asm = row.spec as unknown as ParametricAssemblySpec;
        const layers = (
          Array.isArray(asm?.layers) && asm.layers.length > 0 ? asm.layers : createDefaultDesignLayers()
        )
          .slice()
          .sort((a, b) => a.sortOrder - b.sortOrder);
        const groups: OutlinerLayerGroup[] = layers.map((layer) => ({ layer, parts: [] }));
        const byLayer = new Map(groups.map((g) => [g.layer.layerId, g]));
        for (const p of asm?.parts ?? []) {
          const lid = p.layerId ?? "layer-structure";
          const group = byLayer.get(lid) ?? groups[0];
          if (!group) continue;
          group.parts.push({
            key: p.partKey ?? p.partId,
            partId: p.partId,
            label: p.label || p.partId,
            faceId: `part:${p.partId}:FRONT`,
            ownHidden: Boolean(p.visibilityFlags?.hiddenInScene) || group.layer.visible === false,
            locked: Boolean(p.locked) || Boolean(group.layer.locked),
          });
        }
        return { ...base, layerGroups: groups.filter((g) => g.parts.length > 0 || !g.layer.builtIn), parts: [] };
      }
      if (row.kind === "FLAT_PANEL") {
        return { ...base, layerGroups: null, parts: [] };
      }
      const compiled = compiledById.get(row.studioRowId);
      const nameByPartId = new Map((compiled?.bomItems ?? []).map((b) => [b.partId, b.partName]));
      const seen = new Set<string>();
      const parts: OutlinerPart[] = [];
      for (const pl of compiled?.placements3D ?? []) {
        if (pl.partKind !== "COMPONENT" || seen.has(pl.partKey)) continue;
        seen.add(pl.partKey);
        const faceId = deriveFaceIdFrom3DPartKey(pl.partKey);
        parts.push({
          key: pl.partKey,
          partId: pl.partId,
          label: nameByPartId.get(pl.partId) || format3DPartLabelFa(pl.partKey, faceId),
          faceId,
          ownHidden: Array.isArray(row.hiddenPartKeys) && row.hiddenPartKeys.includes(pl.partKey),
          locked: false,
        });
        if (parts.length >= MAX_PARTS_PER_ROW) break;
      }
      return { ...base, layerGroups: null, parts };
    });
  }, [draft, compiledPlan.rows]);

  const q = query.trim().toLowerCase();

  const visibleModel = React.useMemo(() => {
    if (!q) return model;
    const out: OutlinerRowModel[] = [];
    for (const m of model) {
      if (matches(m.label, q) || matches(m.row.studioRowId, q) || matches(m.kindFa, q)) {
        out.push(m);
        continue;
      }
      const parts = m.parts.filter((p) => matches(p.label, q) || matches(p.key, q));
      const layerGroups = m.layerGroups
        ?.map((g) =>
          matches(g.layer.nameFa, q)
            ? g
            : { ...g, parts: g.parts.filter((p) => matches(p.label, q) || matches(p.key, q)) },
        )
        .filter((g) => g.parts.length > 0);
      if (parts.length > 0 || (layerGroups && layerGroups.length > 0)) {
        out.push({ ...m, parts, layerGroups: layerGroups ?? null });
      }
    }
    return out;
  }, [model, q]);

  // Selection coming from grid / 2D / 3D: expand and reveal the active row.
  React.useEffect(() => {
    if (!activeRowId) return;
    setExpanded((prev) => (prev[activeRowId] ? prev : { ...prev, [activeRowId]: true }));
  }, [activeRowId]);
  React.useEffect(() => {
    activeRowRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [activeRowId]);

  const hiddenCount = countHiddenSceneItems(draft);
  const activeAddr = parseSubPartFaceAddress(activeFaceId);

  const isPartActive = (m: OutlinerRowModel, p: OutlinerPart): boolean => {
    if (m.row.studioRowId !== activeRowId || !activeFaceId) return false;
    if (m.row.kind === "PARAMETRIC_ASSEMBLY") return activeAddr.partId === p.partId;
    return p.faceId !== null && p.faceId === activeFaceId;
  };

  const buildRowPartRef = (row: StudioRow): StudioPartRef => row.kind === 'FLAT_PANEL' ? boardRef(row) : ({
    rowId: row.studioRowId,
    partKey: row.studioRowId,
    partId: row.studioRowId,
    faceId: null,
    labelFa: row.label || row.studioRowId,
    kind: "STANDALONE_ROW",
  });

  const buildChildPartRef = (m: OutlinerRowModel, p: OutlinerPart): StudioPartRef => ({
    rowId: m.row.studioRowId,
    partKey: p.key,
    partId: p.partId ?? p.faceId ?? p.key,
    faceId: p.faceId,
    labelFa: p.label,
    kind:
      m.row.kind === "PARAMETRIC_ASSEMBLY"
        ? "PARAMETRIC_PART"
        : m.row.kind === "COLUMN"
          ? "COLUMN_STAVE"
          : m.row.kind === "COMPOSITE_PROJECT"
            ? "COMPOSITE_SUBITEM"
            : "STANDALONE_ROW",
  });

  const activePartList: StudioPartRef[] = React.useMemo(() => {
    if (selectedParts.length >= 2) return selectedParts;
    if (selectedPartPair) return [selectedPartPair[0], selectedPartPair[1]];
    if (pairAnchorPart) return [pairAnchorPart];
    return [];
  }, [selectedParts, selectedPartPair, pairAnchorPart]);

  const getPairBadgeForRow = (rowId: string): string | null => {
    const idx = activePartList.findIndex((ref) => ref.rowId === rowId && ref.kind === "STANDALONE_ROW");
    return idx >= 0 ? String.fromCharCode(65 + idx) : null;
  };

  const getPairBadgeForPart = (rowId: string, p: OutlinerPart): string | null => {
    const idx = activePartList.findIndex(
      (ref) =>
        ref.rowId === rowId &&
        ref.kind !== "STANDALONE_ROW" &&
        ((p.partId && ref.partId === p.partId) ||
          ref.partKey === p.key ||
          (p.faceId && ref.faceId === p.faceId)),
    );
    return idx >= 0 ? String.fromCharCode(65 + idx) : null;
  };

  const selectRow = (rowId: string, ev?: React.MouseEvent) => {
    if (ev && (ev.ctrlKey || ev.metaKey || activeTool === "pair_connect")) {
      const targetRow = draft.rows.find((r) => r.studioRowId === rowId);
      if (targetRow) {
        selectPartForPairing(buildRowPartRef(targetRow));
        return;
      }
    }
    useStudioStore.getState().clearSelectedPartPair();
    setActiveRow(rowId);
    setSelectedRows([rowId]);
  };

  const selectPart = (rowId: string, p: OutlinerPart, m: OutlinerRowModel, ev?: React.MouseEvent) => {
    if (ev && (ev.ctrlKey || ev.metaKey || activeTool === "pair_connect")) {
      selectPartForPairing(buildChildPartRef(m, p));
      return;
    }
    selectRow(rowId);
    if (p.faceId) setActiveFace(p.faceId);
  };

  const activeIsolationTarget = React.useMemo(() => {
    if (!activeRowId) return null;
    const m = model.find((x) => x.row.studioRowId === activeRowId);
    if (!m) return null;
    const all = m.layerGroups ? m.layerGroups.flatMap((g) => g.parts) : m.parts;
    const activePart = all.find((p) => isPartActive(m, p));
    return { rowId: activeRowId, partKey: activePart?.key ?? ROW_ISOLATION_PART_KEY };
    // isPartActive depends on activeFaceId/activeRowId which are listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, activeRowId, activeFaceId]);

  const toggleIsolation = () => {
    if (sceneIsolation) {
      setSceneIsolation(null);
      return;
    }
    if (activeIsolationTarget) setSceneIsolation(activeIsolationTarget);
  };

  const toggleLayerEye = (rowId: string, layer: DesignLayer) => {
    const nextVisible = layer.visible === false;
    toggleDesignLayerVisible(layer.layerId, nextVisible, rowId);
  };

  const renderPart = (m: OutlinerRowModel, p: OutlinerPart, depth: number, partLockable: boolean) => {
    const rowId = m.row.studioRowId;
    const effectiveHidden = isScenePartHidden(draft, m.row, p.key, p.partId);
    const active = isPartActive(m, p);
    const pairRole = getPairBadgeForPart(rowId, p);
    const idSuffix = p.partId && m.layerGroups ? p.partId : p.key;
    return (
      <div
        key={`${rowId}:${p.key}`}
        role="treeitem"
        aria-level={depth}
        aria-selected={active}
        data-testid={`outliner-part-${rowId}-${idSuffix}`}
        data-ctx-row-id={rowId}
        data-ctx-face-id={p.faceId ?? undefined}
        data-ctx-part-key={p.key}
        data-ctx-part-id={p.partId ?? undefined}
        data-ctx-part-label={p.label}
        data-hidden={effectiveHidden ? "true" : "false"}
        className={cn(
          "flex items-center gap-1 rounded-[2px] py-0.5 pl-1 text-[10.5px]",
          depth === 3 ? "pr-8" : "pr-5",
          pairRole === "A"
            ? "bg-[#114c86] text-white"
            : pairRole === "B"
              ? "bg-[#0f766e] text-white"
              : pairRole
                ? "bg-[#4338ca] text-white"
                : active
                  ? "bg-[#114c86] text-white"
                  : "text-[#d9dde4] hover:bg-[#303237]",
          effectiveHidden && "opacity-50",
        )}
      >
        <button
          type="button"
          onClick={(e) => selectPart(rowId, p, m, e)}
          className="flex min-w-0 flex-1 items-center gap-1 text-right"
          title={p.label}
        >
          {pairRole && (
            <span className="shrink-0 rounded-[2px] bg-black/30 px-1 font-mono text-[9px] font-bold">
              {pairRole}
            </span>
          )}
          <span className="truncate">{p.label}</span>
        </button>
        {partLockable && p.partId ? (
          <button
            type="button"
            aria-label={p.locked ? `بازکردن قفل ${p.label}` : `قفل‌کردن ${p.label}`}
            aria-pressed={p.locked}
            data-testid={`outliner-part-lock-${rowId}-${idSuffix}`}
            onClick={() => togglePartLock(rowId, p.partId!, !p.locked)}
            className={iconBtnClass(p.locked, "lock")}
          >
            {p.locked ? <Lock className="size-3" /> : <Unlock className="size-3" />}
          </button>
        ) : (
          <span className="size-6 shrink-0" aria-hidden />
        )}
        <button
          type="button"
          aria-label={p.ownHidden ? `نمایش ${p.label}` : `مخفی‌کردن ${p.label}`}
          aria-pressed={p.ownHidden}
          data-testid={`outliner-part-eye-${rowId}-${idSuffix}`}
          onClick={() => toggleScenePartHidden(rowId, p.key, p.partId)}
          className={iconBtnClass(p.ownHidden, "eye")}
        >
          {p.ownHidden ? <EyeOff className="size-3" /> : <Eye className="size-3" />}
        </button>
      </div>
    );
  };

  return (
    <section
      dir="rtl"
      aria-label="درخت ساختار پروژه"
      data-testid="studio-outliner"
      className={cn("flex h-full min-h-0 flex-col bg-background text-[10px] text-[#e1e3e8]", className)}
    >
      <div className="flex shrink-0 flex-col gap-1 border-b border-[#141517] bg-[#212226] p-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <ListTree className="size-3 text-[#9fa5b0]" />
            <span className="text-[10px] font-semibold text-[#e1e3e8]">ساختار پروژه</span>
            <span className="font-mono text-[9px] text-[#8d939e]">{draft.rows.length}</span>
          </div>
          <span className="text-[9px] text-[#6d737f]">چشم فقط نمایشی است</span>
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute right-2 top-1/2 size-3 -translate-y-1/2 text-[#6d737f]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="جستجوی ردیف، لایه یا قطعه..."
            aria-label="جستجو در ساختار پروژه"
            data-testid="outliner-search"
            className="h-[22px] w-full rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] pl-6 pr-6 text-[9.5px] text-[#e1e3e8] placeholder:text-[#6d737f] focus:border-[#2f7fe0] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              aria-label="پاک‌کردن جستجو"
              data-testid="outliner-search-clear"
              onClick={() => setQuery("")}
              className="absolute left-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-[#9ca3af] hover:text-white"
            >
              <X className="size-3" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-1">
          <CadTip label={hiddenCount > 0 ? `نمایش همه (${hiddenCount} مخفی)` : "نمایش همه ردیف‌ها و قطعات"} side="bottom">
            <button
              type="button"
              data-testid="outliner-show-all"
              aria-label="نمایش همه"
              disabled={hiddenCount === 0 && !sceneIsolation}
              onClick={() => showAllInScene()}
              className="inline-flex h-[22px] items-center gap-1 rounded-[2px] border border-[#40444e] bg-[#2a2d34] px-1.5 text-[9.5px] text-[#e5e7eb] hover:bg-[#33363e] disabled:opacity-40"
            >
              <Eye className="size-3" />
              {hiddenCount > 0 && <span className="font-mono text-[9px]">{hiddenCount}</span>}
            </button>
          </CadTip>
          <CadTip label={sceneIsolation ? "خروج از حالت ایزوله" : "ایزوله (فقط قطعه انتخاب‌شده در 3D)"} side="bottom">
            <button
              type="button"
              data-testid="outliner-isolate"
              aria-label={sceneIsolation ? "خروج از ایزوله" : "فقط انتخاب‌شده"}
              aria-pressed={Boolean(sceneIsolation)}
              disabled={!sceneIsolation && !activeIsolationTarget}
              onClick={toggleIsolation}
              className={cn(
                "inline-flex h-[22px] items-center gap-1 rounded-[2px] border px-1.5 text-[9.5px] disabled:opacity-40",
                sceneIsolation
                  ? "border-sky-500/50 bg-sky-500/20 text-sky-100"
                  : "border-[#40444e] bg-[#2a2d34] text-[#e5e7eb] hover:bg-[#33363e]",
              )}
            >
              <Focus className="size-3" />
              <span>{sceneIsolation ? "خروج از ایزوله" : "ایزوله"}</span>
            </button>
          </CadTip>
        </div>
      </div>

      <div role="tree" aria-label="ردیف‌ها و قطعات" className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-1.5">
        {visibleModel.length === 0 && (
          <div data-testid="outliner-empty" className="px-2 py-6 text-center text-[11px] text-[#9ca3af]">
            {draft.rows.length === 0 ? "هنوز ردیفی در پروژه نیست." : "موردی با این جستجو پیدا نشد."}
          </div>
        )}
        {visibleModel.map((m) => {
          const rowId = m.row.studioRowId;
          const isActive = rowId === activeRowId;
          const hasChildren = m.layerGroups ? m.layerGroups.length > 0 : m.parts.length > 0;
          const isOpen = hasChildren && (Boolean(q) || Boolean(expanded[rowId]));
          return (
            <div key={rowId} role="none">
              <div
                ref={isActive ? activeRowRef : undefined}
                role="treeitem"
                aria-level={1}
                aria-selected={isActive}
                aria-expanded={hasChildren ? isOpen : undefined}
                data-testid={`outliner-row-${rowId}`}
                data-ctx-row-id={rowId}
                data-active={isActive ? "true" : "false"}
                data-hidden={m.hidden ? "true" : "false"}
                className={cn(
                  "flex items-center gap-1 rounded border py-0.5 pl-1 pr-0.5",
                  isActive
                    ? "border-[#38bdf8]/60 bg-[#0284c7]/20"
                    : "border-transparent hover:bg-[#2a2d34]",
                  m.hidden && "opacity-55",
                )}
              >
                {hasChildren ? (
                  <button
                    type="button"
                    aria-label={isOpen ? "بستن زیرمجموعه" : "باز کردن زیرمجموعه"}
                    data-testid={`outliner-expand-${rowId}`}
                    onClick={() => setExpanded((prev) => ({ ...prev, [rowId]: !isOpen }))}
                    className="inline-flex size-5 shrink-0 items-center justify-center rounded text-[#9ca3af] hover:text-white"
                  >
                    {isOpen ? <ChevronDown className="size-3.5" /> : <ChevronLeft className="size-3.5" />}
                  </button>
                ) : (
                  <span className="size-5 shrink-0" aria-hidden />
                )}
                <button
                  type="button"
                  data-testid={`outliner-row-select-${rowId}`}
                  onClick={(e) => selectRow(rowId, e)}
                  className="flex min-w-0 flex-1 items-center gap-1.5 text-right"
                  title={m.label}
                >
                  {(() => {
                    const rowPairRole = getPairBadgeForRow(rowId);
                    return rowPairRole ? (
                      <span
                        className={cn(
                          "shrink-0 rounded-[2px] px-1 font-mono text-[9px] font-bold text-white",
                          rowPairRole === "A"
                            ? "bg-[#114c86]"
                            : rowPairRole === "B"
                              ? "bg-[#0f766e]"
                              : "bg-[#4338ca]",
                        )}
                      >
                        {rowPairRole}
                      </span>
                    ) : null;
                  })()}
                  <span className="truncate font-medium text-[#f3f4f6]">{m.label}</span>
                  <span className="shrink-0 rounded bg-[#2a2d34] px-1 py-px text-[9.5px] text-[#9ca3af]">
                    {m.kindFa}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={m.locked ? `بازکردن قفل ${m.label}` : `قفل‌کردن ${m.label}`}
                  aria-pressed={m.locked}
                  data-testid={`outliner-row-lock-${rowId}`}
                  onClick={() => setRowLocked(rowId, !m.locked)}
                  className={iconBtnClass(m.locked, "lock")}
                >
                  {m.locked ? <Lock className="size-3" /> : <Unlock className="size-3" />}
                </button>
                <button
                  type="button"
                  aria-label={m.hidden ? `نمایش ${m.label}` : `مخفی‌کردن ${m.label}`}
                  aria-pressed={m.hidden}
                  data-testid={`outliner-row-eye-${rowId}`}
                  onClick={() => setRowHiddenInScene(rowId, !m.hidden)}
                  className={iconBtnClass(m.hidden, "eye")}
                >
                  {m.hidden ? <EyeOff className="size-3" /> : <Eye className="size-3" />}
                </button>
              </div>

              {isOpen && m.layerGroups && (
                <div role="group" className="space-y-0.5 py-0.5">
                  {m.layerGroups.map((g) => {
                    const layerHidden = g.layer.visible === false;
                    const layerLocked = Boolean(g.layer.locked);
                    return (
                      <div key={g.layer.layerId} role="none">
                        <div
                          role="treeitem"
                          aria-level={2}
                          data-testid={`outliner-layer-${rowId}-${g.layer.layerId}`}
                          className={cn(
                            "flex items-center gap-1 rounded py-0.5 pl-1 pr-5 text-[11px] text-[#c4c9d4]",
                            layerHidden && "opacity-55",
                          )}
                        >
                          <Layers className="size-3 shrink-0 text-[#2dd4bf]" />
                          <span className="min-w-0 flex-1 truncate">{g.layer.nameFa}</span>
                          <span className="shrink-0 text-[9.5px] text-[#6b7280]">{g.parts.length}</span>
                          <button
                            type="button"
                            aria-label={layerLocked ? `بازکردن قفل لایه ${g.layer.nameFa}` : `قفل‌کردن لایه ${g.layer.nameFa}`}
                            aria-pressed={layerLocked}
                            data-testid={`outliner-layer-lock-${rowId}-${g.layer.layerId}`}
                            onClick={() => updateDesignLayerFlags(g.layer.layerId, { locked: !layerLocked }, rowId)}
                            className={iconBtnClass(layerLocked, "lock")}
                          >
                            {layerLocked ? <Lock className="size-3" /> : <Unlock className="size-3" />}
                          </button>
                          <button
                            type="button"
                            aria-label={layerHidden ? `نمایش لایه ${g.layer.nameFa}` : `مخفی‌کردن لایه ${g.layer.nameFa}`}
                            aria-pressed={layerHidden}
                            data-testid={`outliner-layer-eye-${rowId}-${g.layer.layerId}`}
                            onClick={() => toggleLayerEye(rowId, g.layer)}
                            className={iconBtnClass(layerHidden, "eye")}
                          >
                            {layerHidden ? <EyeOff className="size-3" /> : <Eye className="size-3" />}
                          </button>
                        </div>
                        {g.parts.map((p) => renderPart(m, p, 3, true))}
                      </div>
                    );
                  })}
                </div>
              )}

              {isOpen && !m.layerGroups && (
                <div role="group" className="space-y-0.5 py-0.5">
                  {m.parts.map((p) => renderPart(m, p, 2, false))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="shrink-0 border-t border-[#3a3d45]">
        <button
          type="button"
          data-testid="outliner-advanced-layers-toggle"
          aria-expanded={advancedLayersOpen}
          onClick={() => setAdvancedLayersOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-2 bg-[#1c1e22] px-2.5 py-1.5 text-[11px] text-[#c4c9d4] hover:text-white"
        >
          <span className="inline-flex items-center gap-1.5">
            <Layers className="size-3.5" />
            مدیریت لایه‌ها (افزودن، تغییر نام، ترتیب، انتقال قطعه)
          </span>
          {advancedLayersOpen ? <ChevronDown className="size-3.5" /> : <ChevronLeft className="size-3.5" />}
        </button>
        {advancedLayersOpen && (
          <div className="max-h-72 overflow-auto border-t border-[#3a3d45]">
            <DesignLayersPanel />
          </div>
        )}
      </div>
    </section>
  );
}
