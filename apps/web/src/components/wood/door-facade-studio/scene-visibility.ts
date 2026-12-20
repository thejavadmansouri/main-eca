import type {
  DesignLayer,
  ParametricAssemblySpec,
  ParametricPart,
  StudioDraft,
  StudioRow,
} from '@warehouse-os/wood-engine';

/**
 * Scene visibility (eye) resolution shared by 2D, 3D and the studio store.
 *
 * Visibility is display-only state stored inside the draft so it survives
 * 2D/3D switches, reloads and saves. It must never change BOM, pricing,
 * nesting or DFM — the compiler ignores these fields entirely.
 */

function draftLayers(draft: StudioDraft | undefined): readonly DesignLayer[] {
  return Array.isArray(draft?.layers) ? draft!.layers : [];
}

/** Layer id a non-parametric row belongs to (top-level field, with legacy `spec.layerId` fallback). */
export function resolveRowLayerId(row: StudioRow): string | null {
  if (typeof row.layerId === 'string' && row.layerId) return row.layerId;
  const specLayer = (row.spec as Record<string, unknown> | undefined)?.layerId;
  return typeof specLayer === 'string' && specLayer ? specLayer : null;
}

function isLayerHidden(layers: readonly DesignLayer[], layerId: string | null | undefined): boolean {
  if (!layerId) return false;
  const layer = layers.find(l => l.layerId === layerId);
  return Boolean(layer && layer.visible === false);
}

/** True when the whole row is hidden in 2D/3D (row eye or its draft-level layer eye). */
export function isRowHiddenInScene(draft: StudioDraft | undefined, row: StudioRow | undefined | null): boolean {
  if (!row) return false;
  if (row.hiddenInScene) return true;
  if (row.kind === 'PARAMETRIC_ASSEMBLY') return false;
  return isLayerHidden(draftLayers(draft), resolveRowLayerId(row));
}

function assemblyLayers(draft: StudioDraft | undefined, asm: ParametricAssemblySpec | undefined): readonly DesignLayer[] {
  if (Array.isArray(asm?.layers) && asm!.layers.length > 0) return asm!.layers;
  return draftLayers(draft);
}

/** Finds the parametric part a compiled placement / BOM item / face address refers to. */
export function findParametricPartForKey(
  asm: ParametricAssemblySpec | undefined,
  partKey: string | null | undefined,
  partId?: string | null,
): ParametricPart | undefined {
  const parts = Array.isArray(asm?.parts) ? asm!.parts : [];
  if (parts.length === 0) return undefined;
  return (
    parts.find(p => (partKey && (p.partKey === partKey || p.partId === partKey))) ??
    parts.find(p => (partId && (p.partId === partId || partId.includes(p.partId)))) ??
    undefined
  );
}

/** True when a parametric part is hidden by its own eye, its layer eye, or the row eye. */
export function isParametricPartHiddenInScene(
  draft: StudioDraft | undefined,
  row: StudioRow,
  part: ParametricPart | undefined,
): boolean {
  if (isRowHiddenInScene(draft, row)) return true;
  if (!part) return false;
  if (part.visibilityFlags?.hiddenInScene) return true;
  const asm = row.spec as unknown as ParametricAssemblySpec;
  return isLayerHidden(assemblyLayers(draft, asm), part.layerId);
}

/**
 * True when a compiled part (placement / BOM component) is hidden in the scene.
 * - Parametric assemblies: part eye + part layer eye.
 * - Other rows: `row.hiddenPartKeys`.
 * - Any row: row eye / row layer eye hides everything.
 */
export function isScenePartHidden(
  draft: StudioDraft | undefined,
  row: StudioRow | undefined | null,
  partKey: string | null | undefined,
  partId?: string | null,
): boolean {
  if (!row) return false;
  if (isRowHiddenInScene(draft, row)) return true;
  if (row.kind === 'PARAMETRIC_ASSEMBLY') {
    const asm = row.spec as unknown as ParametricAssemblySpec;
    const part = findParametricPartForKey(asm, partKey, partId);
    return isParametricPartHiddenInScene(draft, row, part);
  }
  if (!partKey) return false;
  return Array.isArray(row.hiddenPartKeys) && row.hiddenPartKeys.includes(partKey);
}

/** Number of rows / parts / layers currently hidden by any eye (for "show all" affordances). */
export function countHiddenSceneItems(draft: StudioDraft | undefined): number {
  if (!draft) return 0;
  let count = draftLayers(draft).filter(l => l.visible === false).length;
  for (const row of draft.rows) {
    if (row.hiddenInScene) count += 1;
    count += Array.isArray(row.hiddenPartKeys) ? row.hiddenPartKeys.length : 0;
    if (row.kind === 'PARAMETRIC_ASSEMBLY') {
      const asm = row.spec as unknown as ParametricAssemblySpec;
      count += (asm.layers ?? []).filter(l => l.visible === false).length;
      count += (asm.parts ?? []).filter(p => p.visibilityFlags?.hiddenInScene).length;
    }
  }
  return count;
}

/** Removes display-only state so it never leaks into saved templates. */
export function stripSceneDisplayState(row: StudioRow): StudioRow {
  const { hiddenInScene: _h, hiddenPartKeys: _k, locked: _l, ...rest } = row;
  void _h;
  void _k;
  void _l;
  if (rest.kind !== 'PARAMETRIC_ASSEMBLY') return rest as StudioRow;
  const asm = rest.spec as unknown as ParametricAssemblySpec;
  if (!Array.isArray(asm?.parts)) return rest as StudioRow;
  return {
    ...rest,
    spec: {
      ...(rest.spec as Record<string, unknown>),
      parts: asm.parts.map(p =>
        p.visibilityFlags?.hiddenInScene
          ? { ...p, visibilityFlags: { ...p.visibilityFlags, hiddenInScene: false } }
          : p,
      ),
    },
  } as StudioRow;
}
