import {
  boardMateSchema, boardMountSchema, mountMembers, parametricFurnitureConfigSchema,
  type ParametricAssemblySpec, type StaveSpec, type StudioColumnRowSpec,
  type StudioCompositeProjectSpec, type StudioDraft, type StudioRow,
} from '@warehouse-os/wood-engine';
import { shelfSlots } from './board-units';
import type { StudioStoreState, isPartOrLayerLocked, parseSubPartFaceAddress } from './studio-store';

const stale = 'قطعه پیدا نشد. دوباره روی خود قطعه کلیک کنید.';
const locked = 'قطعه یا لایه قفل است. ابتدا قفل را باز کنید.';
const last = 'برای حذف آخرین قطعه، کل مجموعه را انتخاب کنید.';

function withoutParts(spec: ParametricAssemblySpec, keys: Set<string>) {
  const removed = spec.parts.filter(p => keys.has(p.partKey));
  if (removed.length !== keys.size) throw Error(stale);
  if (removed.length === spec.parts.length) throw Error(last);
  const ids = new Set(removed.map(p => p.partId));
  const gone = (id?: string) => !!id && ids.has(id);
  const parts = spec.parts.filter(p => !gone(p.partId));
  const next: ParametricAssemblySpec = {
    ...spec, parts,
    joints: spec.joints.filter(j => !gone(j.partAId) && !gone(j.partBId)),
    constraints: spec.constraints.filter(c => !gone(c.targetPartId) && !gone(c.referencePartId)
      && !c.targetPartIds?.some(gone) && !c.referencePartIds?.some(gone)),
    overrideConflicts: spec.overrideConflicts?.filter(c => !gone(c.partId)),
  };
  const cfg = parametricFurnitureConfigSchema.safeParse(spec.furnitureConfig).data;
  if (!cfg) return next;

  // Keep the generator in sync, so resizing later cannot resurrect a deleted piece.
  const omitted = new Set([...(cfg.omittedPartKeys ?? []), ...keys]);
  for (const z of cfg.zones) {
    const prefix = 'shelf-bay-' + z.id + '-';
    const slots = shelfSlots(z, z.boardShelfCount ?? 0);
    const keep = slots.filter(n => !keys.has(prefix+n));
    const door = z.boardDoorOpening;
    if (door && !parts.some(p => p.partKey.startsWith('zone-'+z.id+'-door-'))) {
      delete z.boardDoorOpening;
    } else if (door && [door.above, door.below].some(k => k && keys.has(k))) {
      throw Error('درب به این طبقه متصل است. ابتدا درب را جابه‌جا یا حذف کنید.');
    }
    if (keep.length === slots.length) continue;
    z.boardShelfCount = keep.length;
    z.boardShelfSlots = keep;
    cfg.boardShelfFits ??= {};
    for (const n of slots) {
      const key = prefix+n;
      omitted.delete(key);
      const p = parts.find(p => p.partKey === key);
      if (!p) delete cfg.boardShelfFits[key];
      else cfg.boardShelfFits[key] = {
        ...(cfg.boardShelfFits[key] ?? {anchor:'LEFT', offsetMm:0, frontGapMm:0}),
        elevationMm:p.localTransformMm.yMm-p.dimsMm.thicknessMm/2,
      };
    }
  }
  cfg.omittedPartKeys = [...omitted];
  return { ...next, furnitureConfig: cfg };
}

function withoutColumnParts(row: StudioRow, keys: Set<string>, bom: Set<string>) {
  const spec = row.spec as StudioColumnRowSpec;
  const col = spec.columnSpec as {staves?: StaveSpec[]; closedLoop?: boolean};
  const plates = { ...spec.platesConfig };
  const staves = col?.staves ?? [];
  for (const key of keys) {
    if (staves.some(s => s.id === key)) continue;
    if (!bom.has(key)) throw Error('این ضلع از فرم ستون ساخته می‌شود. تعداد اضلاع را در تنظیمات ستون تغییر دهید.');
    if (key === 'top-cap' || key === 'bottom-cap') {
      const end = key === 'top-cap' ? 'topCap' : 'bottomCap';
      plates[end] = {...plates[end], enabled:false};
    } else if (plates.bulkheadItems?.some(b => b.id === key)) {
      plates.bulkheadItems = plates.bulkheadItems.filter(b => b.id !== key);
    } else if (key.startsWith('bulkhead-')) {
      plates.bulkheadOverrides = {...plates.bulkheadOverrides, [key]:{...plates.bulkheadOverrides?.[key],enabled:false}};
    } else throw Error(stale);
  }
  const rest = staves.filter(s => !keys.has(s.id));
  if (rest.length === staves.length) return {...spec, platesConfig: plates};
  if (!rest.length) throw Error(last);
  if (!col.closedLoop) {
    rest[0] = {...rest[0]!, jointToPrev:undefined};
    const end = rest.at(-1)!;
    rest[rest.length-1] = {...end, miterEdges:{...end.miterEdges, right:{kind:'NONE',angleDeg:0}}};
  }
  return {...spec, columnSpec:{...col, staves:rest}, platesConfig:plates};
}

function detach(row: StudioRow, removed: Set<string>) {
  if (!removed.size) return row;
  const mate = boardMateSchema.safeParse(row.spec.boardMate).data;
  const mount = boardMountSchema.safeParse(row.spec.boardMount).data;
  const spec = {...row.spec};
  if (mate && removed.has(mate.hostId)) delete spec.boardMate;
  if (mount && mountMembers(row.studioRowId, mount).some(([id]) => removed.has(id))) {
    if (removed.has(mount.left) || removed.has(mount.right)) delete spec.boardMount;
    else {
      if (mount.door && removed.has(mount.door)) delete mount.door;
      if (mount.top && removed.has(mount.top)) delete mount.top;
      mount.shelves = mount.shelves.filter(s => !removed.has(s.id));
      spec.boardMount = mount;
    }
  }
  return spec.boardMate === row.spec.boardMate && spec.boardMount === row.spec.boardMount ? row : {...row,spec};
}

// Resolve every target against the same snapshot before committing a single undo step.
// An unknown child must never fall back to deleting its parent.
export function deletePieces(state: StudioStoreState, isLocked: typeof isPartOrLayerLocked,
  address: typeof parseSubPartFaceAddress, wholeRow = false): StudioDraft | null {
  const {draft, activeRowId, selectedRowIds, selectedParts, pairAnchorPart} = state;
  const removed = new Set<string>();
  const children = new Map<string, Set<string>>();
  const add = (id: string, face?: string | null, key?: string) => {
    const row = draft.rows.find(r => r.studioRowId === id);
    if (!row) throw Error(stale);
    if (row.kind === 'FLAT_PANEL' || (!face && !key)) {
      if (isLocked(draft,id)) throw Error(locked);
      removed.add(id);
      return;
    }
    const addr = address(face);
    let child = addr.subItemId ?? addr.partId ?? key;
    if (row.kind === 'PARAMETRIC_ASSEMBLY') {
      const spec = row.spec as unknown as ParametricAssemblySpec;
      const part = spec.parts.find(p => p.partId === child || p.partKey === child || p.partKey === key ||
        (face && Object.values(p.faces ?? {}).some(f => f?.faceId === face || f?.canvas?.faceId === face)));
      if (!part) throw Error(stale);
      child = part.partKey;
    }
    if (!child) throw Error(stale);
    if (isLocked(draft,id,child)) throw Error(locked);
    const keys = children.get(id) ?? new Set<string>();
    keys.add(child);
    children.set(id,keys);
  };
  const refs = selectedParts.length ? selectedParts : pairAnchorPart ? [pairAnchorPart] : [];
  if (wholeRow && activeRowId) add(activeRowId);
  else if (refs.length) {
    for (const ref of refs) add(ref.rowId, ref.faceId ?? ref.partId, ref.partKey);
  } else {
    const active = draft.rows.find(r => r.studioRowId === activeRowId);
    const face = state.activeFaceId ?? state.activeStaveId ?? state.activeSubItemId;
    if (active && face && active.kind !== 'FLAT_PANEL') add(active.studioRowId,face);
    else if (selectedRowIds.length && (!activeRowId || selectedRowIds.includes(activeRowId))) {
      selectedRowIds.forEach(id => add(id));
    } else if (active?.kind === 'FLAT_PANEL') add(active.studioRowId);
    else return null;
  }
  const rows = draft.rows.filter(r => !removed.has(r.studioRowId)).map((r,i) => {
    const support = r.boardSupport;
    if (support && (removed.has(support.rowId) || children.get(support.rowId)?.has(support.partKey)))
      throw Error('بدنه‌ای روی این قطعه قرار دارد. ابتدا آن را جابه‌جا یا حذف کنید.');
    const row = detach(r,removed);
    const id = r.studioRowId;
    if (row !== r && isLocked(draft,id)) throw Error(locked);
    const keys = children.get(id);
    const next = removed.size && row.rowOrder !== i ? {...row,rowOrder:i} : row;
    if (!keys) return next;
    if (r.kind === 'PARAMETRIC_ASSEMBLY') {
      const spec = withoutParts(r.spec as unknown as ParametricAssemblySpec,keys);
      const hiddenPartKeys = r.hiddenPartKeys?.filter(key => !keys.has(key));
      return {...next, spec, ...(r.hiddenPartKeys ? {hiddenPartKeys} : {})};
    }
    if (r.kind === 'COLUMN') {
      const items = state.compiledPlan.rows.find(c => c.studioRowId === id)?.bomItems ?? [];
      return {...next,spec:withoutColumnParts(r,keys,new Set(items.map(b => b.partKey)))};
    }
    if (r.kind === 'COMPOSITE_PROJECT') {
      const spec = r.spec as unknown as StudioCompositeProjectSpec;
      // Composite BOM keys prefix the nested part key with the subitem ID.
      const pending = new Set(keys);
      const subItems = spec.subItems.flatMap(sub => {
        if (pending.delete(sub.subItemId)) return [];
        if (sub.kind !== 'PARAMETRIC_ASSEMBLY') return [sub];
        const assembly = sub.spec as unknown as ParametricAssemblySpec;
        const nested = assembly.parts.filter(p => pending.delete(sub.subItemId+'-'+p.partKey));
        if (!nested.length) return [sub];
        if (sub.spec.locked) throw Error(locked);
        return [{...sub, spec:withoutParts(assembly,new Set(nested.map(p => p.partKey)))}];
      });
      if (pending.size) throw Error(stale);
      if (!subItems.length) throw Error(last);
      return {...next,spec:{...spec,subItems}};
    }
    throw Error('این بخش جداگانه قابل حذف نیست. کل ردیف را انتخاب کنید.');
  });
  return {...draft, rows};
}
