import {
  buildParametricFurnitureAssembly, compileStudioDraftToOrderPlan, parametricFurnitureConfigSchema,
  type ParametricAssemblySpec, type StudioDraft, type StudioRow,
} from '@warehouse-os/wood-engine';

export type Bay = { id: string; kind: 'door' | 'open' | 'drawers'; count: number; shelves: number };
export type Layout = { bays: Bay[]; rack: boolean };
const rackId = 'board-rack';

// A shelf's slot is part of its persistent ID, including custom machining and supports.
export function shelfSlots(zone: { boardShelfSlots?: number[]; boardShelfCount?: number } | undefined, count: number) {
  const slots = (zone?.boardShelfSlots ?? []).slice(0, count);
  for (let n = 1; slots.length < count && n <= 8; n++) {
    if (!slots.includes(n)) slots.push(n);
  }
  return slots;
}

export function readLayout(row: StudioRow): Layout | null {
  const parsed = parametricFurnitureConfigSchema.safeParse(row.spec.furnitureConfig);
  if (!parsed.success || !parsed.data.boardThicknessMm) return null;
  const { zones, dividers, stemwareRacks } = parsed.data;
  // Keep positioned, double-sided and manually divided projects in the full inspector.
  if (dividers.length || !zones.length || zones.length > 4 || zones.some(z =>
    z.side !== 'FRONT' || z.startXMm != null || z.bottomElevationMm != null || z.heightMm != null ||
    z.widthMode !== 'FLEX' || z.weight !== 1 || z.front === 'GLASS_DOOR' || z.drawerHeightsMm ||
    z.drawerCount > 6 || z.leafCount > 4 || (z.drawerCount > 0 && z.front !== 'OPEN'))) return null;
  return {
    bays: zones.map(z => {
      const drawers = z.kind === 'DRAWER_STACK' || z.drawerCount > 0;
      return { id: z.id, kind: drawers ? 'drawers' : z.front === 'DOOR' ? 'door' : 'open',
        count: drawers ? z.drawerCount || 2 : z.leafCount, shelves: z.boardShelfCount ?? 0 };
    }),
    rack: stemwareRacks.some(r => r.id === rackId),
  };
}

export function rebuildLayout(row: StudioRow, draft: StudioDraft, layout: Layout) {
  const previous = row.spec as unknown as ParametricAssemblySpec;
  const cfg = parametricFurnitureConfigSchema.parse(previous.furnitureConfig);
  const { bays, rack } = layout;
  if (!readLayout(row) || !bays.length || bays.length > 4 || new Set(bays.map(b => b.id)).size !== bays.length)
    throw Error('دهانه‌ها را در تنظیمات بدنه بررسی کنید.');
  const t = cfg.boardThicknessMm!;
  const counter = cfg.countertop?.enabled ? cfg.countertop : undefined;
  const clearWidth = cfg.totalLengthMm - cfg.leftWall.thicknessMm - cfg.rightWall.thicknessMm -
    (counter ? counter.overhangLeftMm + counter.overhangRightMm : 0);
  const bayWidth = (clearWidth - (bays.length - 1) * t) / bays.length;
  const depth = cfg.totalDepthMm - (counter ? counter.overhangFrontMm + counter.overhangBackMm : 0);
  const ceiling = cfg.totalHeightMm - (counter?.thicknessMm ?? 0) - cfg.topStyle.thicknessMm;
  const work = cfg.shelves.find(s => s.id === 'work');
  const height = Math.min(ceiling, work?.elevationFromFloorMm ?? Infinity) - cfg.plinthHeightMm - t;
  if (bayWidth < 120 || height < 100 || depth < 120) throw Error('عرض، عمق یا ارتفاع دهانه کافی نیست.');
  if (cfg.shelves.some(s => s.zoneId && !bays.some(b => b.id === s.zoneId)))
    throw Error('طبقه‌ای به دهانه حذف‌شده متصل است.');
  const zones = bays.map(b => {
    const drawers = b.kind === 'drawers';
    if (!Number.isInteger(b.count) || b.count < 1 || b.count > (drawers ? 6 : 4) ||
        !Number.isInteger(b.shelves) || b.shelves < 0 || b.shelves > 8)
      throw Error('تعداد درب، کشو و طبقه را بررسی کنید.');
    if (drawers && (height < b.count * 100 + 3 || depth < 220))
      throw Error('برای این تعداد کشو فضای کافی نیست.');
    if (b.kind === 'door' && bayWidth < b.count * 80)
      throw Error('عرض دهانه برای تعداد درب کافی نیست.');
    if (!drawers && (height - b.shelves * t) / (b.shelves + 1) < 40)
      throw Error('فاصله بین طبقه‌ها کافی نیست.');
    const old = cfg.zones.find(z => z.id === b.id);
    return {
      ...old, id: b.id,
      ...(old?.boardShelfSlots ? { boardShelfSlots: shelfSlots(old, drawers ? 0 : b.shelves) } : {}),
      ...(b.kind!=='door' ? {boardDoorOpening:undefined} : {}),
      kind: drawers ? 'DRAWER_STACK' as const : b.kind === 'door' ? 'CABINET' as const : 'OPEN' as const,
      front: b.kind === 'door' ? 'DOOR' as const : 'OPEN' as const,
      drawerCount: drawers ? b.count : 0, leafCount: b.kind === 'door' ? b.count : 1,
      boardShelfCount: drawers ? 0 : b.shelves,
    };
  });
  const display = cfg.shelves.find(s => s.id === 'display');
  if (rack && (!display || !work || clearWidth < 360 || depth < 300 ||
      display.elevationFromFloorMm - work.elevationFromFloorMm - work.thicknessMm < 32))
    throw Error('فضای کافی برای جاگیلاسی زیر طبقه بالا وجود ندارد.');
  const racks = cfg.stemwareRacks.filter(r => r.id !== rackId);
  const shelfKeys = new Set(zones.flatMap(z=>Array.from({length:z.boardShelfCount},
    (_,i)=>'shelf-bay-'+z.id+'-'+(z.boardShelfSlots?.[i] ?? i+1))));
  const boardShelfFits = cfg.boardShelfFits && Object.fromEntries(Object.entries(cfg.boardShelfFits)
    .filter(([key])=>!key.startsWith('shelf-bay-') || shelfKeys.has(key)));
  const built = buildParametricFurnitureAssembly({
    ...cfg, zones, boardShelfFits, boardUnits: true,
    stemwareRacks: rack ? [...racks, cfg.stemwareRacks.find(r => r.id === rackId) ??
      { id: rackId, shelfId: 'display', mode: 'HARDWARE_ACCESSORY', widthMm: 360, depthMm: 240, heightMm: 32 }] : racks,
  }, previous, draft.workshopStandards?.cabinetCalc);
  if (built.spec.overrideConflicts?.some(c => !previous.overrideConflicts?.some(p => p.conflictId === c.conflictId)))
    throw Error('این تغییر قطعه‌ای با ویرایش دستی را حذف می‌کند. ابتدا ویرایش آن را بررسی کنید.');
  const issue = built.solved.issues.find(i => i.severity === 'BLOCKED');
  if (issue) throw Error(issue.message);
  return { spec: built.spec, widthMm: bayWidth, heightMm: height };
}

export function validateUnit(row: StudioRow, draft: StudioDraft) {
  const related = draft.rows.some(r=>r.boardSupport?.rowId===row.studioRowId);
  const rows = row.boardSupport || related ? [...draft.rows.filter(r=>r.studioRowId!==row.studioRowId),row] : [row];
  const plan = compileStudioDraftToOrderPlan({ ...draft, rows }, { orderId: draft.orderId ?? 'board-unit' });
  const issue = plan.rows.flatMap(r=>r.dfmIssues.filter(i=>i.severity==='BLOCKED' &&
    (r.studioRowId===row.studioRowId || i.anchor.field==='boardSupport')))[0];
  if (issue) throw Error(issue.message);
}
