import {
  boardMateSchema, boardMountSchema, boardPanelRole, mountMembers, solveBoardMount, resolveBoardMounts,
  type BoardMount, type StudioDraft, type StudioRow,
} from '@warehouse-os/wood-engine';
import { makePanel, nextBoardX, panelBox, pasteRow, withBoardOrigin } from './panel-layout';
import { applyRowOptionPatch } from './row-option-helpers';
import { isPartOrLayerLocked } from './studio-store';

export function mountFor(rows: StudioRow[], id?: string | null) {
  if (!id) return;
  for (const row of rows) {
    if (row.spec.boardMount === undefined) continue;
    const result = boardMountSchema.safeParse(row.spec.boardMount);
    if (result.success && mountMembers(row.studioRowId, result.data).some(([key]) => key === id))
      return { anchor: row.studioRowId, mount: result.data };
  }
}

export function startingMount(rows: StudioRow[], active?: string | null) {
  const existing = mountFor(rows, active);
  const occupied = new Set<string>();
  for (const r of rows) {
    if (r.spec.boardMount === undefined || r.studioRowId === existing?.anchor) continue;
    const info = boardMountSchema.safeParse(r.spec.boardMount);
    if (info.success) for (const [key] of mountMembers(r.studioRowId, info.data)) occupied.add(key);
  }
  const choices = rows.filter(r => {
    if (r.spec.boardMate !== undefined || !panelBox(withBoardOrigin(r)) || r.quantity !== 1 || r.spec.panelOutlineMm) return false;
    return !occupied.has(r.studioRowId);
  });
  const shelf = choices.find(r => r.studioRowId === active && boardPanelRole(r.spec) === 'SHELF')
    ?? choices.find(r => boardPanelRole(r.spec) === 'SHELF')
    ?? choices.find(r => r.studioRowId === active && !boardPanelRole(r.spec))
    ?? choices.find(r => !boardPanelRole(r.spec));
  const left = choices.find(r => boardPanelRole(r.spec) === 'SIDE_LEFT');
  const right = choices.find(r => boardPanelRole(r.spec) === 'SIDE_RIGHT');
  const height = Number(left?.spec.heightMm ?? right?.spec.heightMm ?? 900);
  const mount: BoardMount = existing?.mount ?? {
    left: left?.studioRowId ?? '', right: right?.studioRowId ?? '',
    elevationMm: Math.floor(height / 2), setbackMm: 0, shelves: [],
  };
  return { choices, anchor: existing?.anchor ?? shelf?.studioRowId ?? '', mount,
    generate: !existing && !left && !right, height, editing: !!existing };
}

export type MountSetup = ReturnType<typeof startingMount>;

export function prepareMount(draft: StudioDraft, form: MountSetup) {
  const { anchor, generate, height } = form;
  const byId = new Map(draft.rows.map(r => [r.studioRowId, r]));
  const shelf = byId.get(anchor);
  if (!shelf) throw Error('یک قطعه مستطیلی با تعداد یک برای طبقه انتخاب کنید.');
  const mount = { ...form.mount };
  let start = nextBoardX(draft.rows);
  function placeNew(row: StudioRow) {
    row.spec.boardOriginMm = { x: start, y: 0 };
    start += Number(row.spec.widthMm) + 60;
    byId.set(row.studioRowId, row);
    return row.studioRowId;
  }
  if (generate) {
    if (!Number.isFinite(height) || height <= 0) throw Error('ارتفاع دیواره را وارد کنید.');
    const widthMm = Number(shelf.spec.heightMm) + mount.setbackMm;
    for (const side of ['left', 'right'] as const) {
      mount[side] = placeNew(makePanel({ x: start, y: 0, widthMm, heightMm: height }));
    }
  }
  if (!mount.left || !mount.right) throw Error('هر دو دیواره را انتخاب کنید.');
  // An empty picker explicitly means "copy primary". Persist actual IDs only.
  mount.shelves = mount.shelves.map(level => level.id ? level : {
    ...level, id: placeNew(pasteRow(draft, shelf)),
  });
  if (!boardMountSchema.safeParse(mount).success) throw Error('اندازه‌ها باید مثبت یا صفر باشند.');
  const results: StudioRow[] = [], sources: StudioRow[] = [];
  for (const [id, role] of mountMembers(anchor, mount)) {
    const original = byId.get(id);
    const row = original && withBoardOrigin(original,start);
    if (!original || !row || !panelBox(row)) throw Error('قطعه در دسترس نیست. جایگزین آن را انتخاب کنید.');
    if (original !== row) start += Number(row.spec.widthMm) + 60;
    if (row.spec.boardMate !== undefined) throw Error('ابتدا اتصال قطعه را جدا کنید.');
    const owner = mountFor(draft.rows, id);
    if (owner && owner.anchor !== anchor) throw Error('این قطعه در مونتاژ دیگری است.');
    if (isPartOrLayerLocked(draft, id)) throw Error('قفل قطعه را باز کنید.');
    if (draft.rows.includes(original)) sources.push(original);
    const next = applyRowOptionPatch(row, 'spec.productCategory', { state: 'VALUE', value: role });
    if (id === anchor) next.spec.boardMount = mount;
    results.push(next);
  }
  if (new Set(results.map(r => r.studioRowId)).size !== results.length) throw Error('قطعه تکراری انتخاب شده است.');
  const model = solveBoardMount(new Map(results.map(r => [r.studioRowId, r])), anchor, mount,
    draft.projectDefaults.thicknessMm);
  if (draft.rows.some(r => r.spec.boardMate !== undefined)) {
    for (const row of results) byId.set(row.studioRowId,row);
    const { mates } = resolveBoardMounts(Array.from(byId.values()),draft.projectDefaults.thicknessMm);
    const conflict = mates.collisions.find(c => mates.boxes.get(c.a)?.parentAssemblyId === 'board:'+anchor);
    if (conflict) throw Error(conflict.message);
    for (const [id,message] of mates.errors) {
      const host = boardMateSchema.safeParse(byId.get(id)?.spec.boardMate).data?.hostId;
      if (results.some(r => r.studioRowId === host)) throw Error(message);
    }
  }
  return { model, results, sources };
}
