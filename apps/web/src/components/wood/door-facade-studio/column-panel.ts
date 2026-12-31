import type {
  CanonicalBomItem, StudioColumnFaceOverride, StudioColumnRowSpec, StudioFlatPanelSpec, StudioRow,
} from '@warehouse-os/wood-engine';
import { resolveRowFaceCanvas, resolveRowOrStaveSurface, writeRowFaceCanvas, writeRowOrStaveSurface } from './studio-store';

export type PanelPart = Pick<CanonicalBomItem,
  'faceId' | 'partName' | 'finishedDims' | 'thicknessMm' | 'materialType' | 'materialRole' | 'sheetNestable'>;

// A view for the existing door controls. Never insert this row in the draft.
export function columnPanel(row: StudioRow, part: PanelPart): StudioRow {
  const id = part.faceId!;
  const sp = row.spec as StudioColumnRowSpec;
  const override = sp.faceOverrides?.[id];
  const polygon = /^face-(\d+)$/.exec(id);
  const defaultLabel = polygon ? `ضلع ${(Number(polygon[1]) + 1).toLocaleString('fa-IR')}` : part.partName;
  const canvas = resolveRowFaceCanvas(row, id) ?? undefined;
  const surface = resolveRowOrStaveSurface(row, id) ?? undefined;
  return {
    studioRowId: `${row.studioRowId}/${id}`,
    kind: 'FLAT_PANEL',
    label: override?.panelLabel ?? defaultLabel,
    quantity: override?.panelQuantity ?? 1,
    options: { ...override?.panelOptions, ...canvas?.options },
    spec: {
      ...part.finishedDims,
      thicknessMm: part.thicknessMm,
      productCategory: override?.productCategory ?? 'DOOR',
      materialType: override?.materialType ?? part.materialType,
      role: override?.panelRole ?? part.materialRole,
      routeProfile: override?.routeProfile,
      canvas, surface,
    },
  };
}

export function editColumnPanel(
  row: StudioRow, part: PanelPart, change: Partial<StudioRow> | ((panel: StudioRow) => StudioRow),
): StudioRow {
  const id = part.faceId;
  if (!id || row.kind !== 'COLUMN' || row.locked) return row;
  const panel = columnPanel(row, part);
  const edited = typeof change === 'function' ? change(panel) : { ...panel, ...change };
  if (edited.kind !== 'FLAT_PANEL' || !Number.isSafeInteger(edited.quantity) || edited.quantity < 1 ||
      (!part.sheetNestable && edited.quantity !== panel.quantity)) return row;

  const before = panel.spec as StudioFlatPanelSpec;
  const after = edited.spec as StudioFlatPanelSpec;
  const sp = row.spec as StudioColumnRowSpec;
  const previous = sp.faceOverrides?.[id];
  const override: StudioColumnFaceOverride = { ...previous, faceId: id };
  if (panel.label !== edited.label) override.panelLabel = edited.label;
  if (panel.quantity !== edited.quantity) override.panelQuantity = edited.quantity;
  if (before.materialType !== after.materialType) override.materialType = after.materialType;
  if (before.productCategory !== after.productCategory) override.productCategory = after.productCategory;
  if (before.role !== after.role) override.panelRole = after.role;
  if (before.routeProfile !== after.routeProfile) override.routeProfile = after.routeProfile;

  const opts = { ...previous?.panelOptions };
  const canvasOptions = { ...before.canvas?.options };
  let changedCanvas = after.canvas !== before.canvas;
  for (const key of new Set([...Object.keys(panel.options ?? {}), ...Object.keys(edited.options ?? {})])) {
    const value = edited.options?.[key];
    if (value === panel.options?.[key]) continue;
    if (canvasOptions[key]) {
      delete canvasOptions[key];
      changedCanvas = true;
    }
    if (!value || value.state === 'INHERITED') delete opts[key];
    else opts[key] = value;
    if (key === 'finish.coating') delete override.finish;
    if (key === 'grain.direction') delete override.grainDirection;
  }
  override.panelOptions = Object.keys(opts).length ? opts : undefined;
  let next: StudioRow = { ...row, spec: {
    ...sp, faceOverrides: { ...sp.faceOverrides, [id]: override },
  } };
  if (changedCanvas && after.canvas) {
    next = writeRowFaceCanvas(next, {
      ...after.canvas, faceId: id, options: canvasOptions,
      faceEdges: before.canvas?.faceEdges ?? after.canvas.faceEdges,
    }, id);
  }
  if (after.surface && after.surface !== before.surface) {
    next = writeRowOrStaveSurface(next, id, () => after.surface!);
  }
  return next;
}
