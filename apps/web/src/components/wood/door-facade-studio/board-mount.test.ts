import { expect, it } from 'vitest';
import { compileStudioDraftToOrderPlan, studioDraftSchema, type StudioRow } from '@warehouse-os/wood-engine';
import { createEmptyFreeEntryDraft } from '@/app/admin/wood-industry/studio-preview/preview-drafts';
import { makePanel, pasteRow } from './panel-layout';
import { prepareMount, startingMount, mountFor } from './board-assembly';
import { createStudioStore } from './studio-store';
import { studioPlanToWizardNestingParts } from './studio-wizard-adapter';
import { buildStudioScene, disposeThreeHierarchy } from './three-scene-builder';
import { buildSurface } from './panel-operations';

function panel(widthMm: number, heightMm: number, id: string): StudioRow {
  return { ...makePanel({ x: 0, y: 0, widthMm, heightMm }), studioRowId: id };
}
it('mounts quick-entry panels in one reversible operation without changing unrelated rows', () => {
  const rows = [panel(1800,900,'front'),panel(600,900,'left'),panel(600,900,'right'),panel(1800,600,'shelf')];
  for (const row of rows) delete row.spec.boardOriginMm;
  const state = createStudioStore({...createEmptyFreeEntryDraft('counter'),rows}).getState;
  const draft = state().draft;
  const start = startingMount(draft.rows,'shelf');
  expect(start.anchor).toBe('shelf');
  const {sources,results} = prepareMount(draft,{...start,generate:false,
    mount:{left:'left',right:'right',elevationMm:884,setbackMm:0,shelves:[]}});
  expect(draft.rows.every(r => !r.spec.boardOriginMm)).toBe(true);
  expect(state().replaceBoardPanels(sources,results,'mount')).toBe(true);
  expect(state().draft.rows[0].spec.boardOriginMm).toBeUndefined();
  expect(state().compiledPlan.rows[3].placements3D[0].positionMm.y).toBe(892);
  expect(state().compiledPlan.bomItems).toHaveLength(4);
  state().undo();
  expect(state().draft.rows).toEqual(draft.rows);
});

function setup() {
  const shelf = panel(700,400,'shelf');
  Object.assign(shelf.spec, buildSurface([{ kind: 'groove', id: 'arc', x: 100, y: 200, dx: 400, dy: 0,
    width: 20, rise: 100, through: false, depth: 6 }], 700,400,16).spec, { boardRotationDeg: 35 });
  const state = createStudioStore({ ...createEmptyFreeEntryDraft('mount'), rows: [shelf] }).getState;
  const start = startingMount(state().draft.rows, 'shelf');
  start.mount.setbackMm = 20;
  return { state, start };
}

it('generates two flush sides in one commit and recomputes after edits without stale cached placements', () => {
  const { state, start } = setup();
  const { sources, results } = prepareMount(state().draft,start);
  expect(state().draft.rows).toHaveLength(1);
  expect(state().replaceBoardPanels(sources, results, 'mount')).toBe(true);
  const plan = () => state().compiledPlan;
  const positions = () => plan().rows.map(r => r.placements3D[0].positionMm);
  const original = [{ x:0, y:458, z:-220 }, { x:-358,y:450,z:-210 }, { x:358,y:450,z:-210 }];
  expect(positions()).toEqual(original);
  expect(plan().dfm.status).not.toBe('BLOCKED');
  const nesting = () => studioPlanToWizardNestingParts(plan());
  expect(nesting().summary.totalEligiblePhysicalPieces).toBe(3);
  expect(nesting().nestableRawParts[0].cncOps).toContainEqual(expect.objectContaining({ opId:'arc',depthMm:6 }));
  expect(state().undo()).toBe(true);
  expect(state().draft.rows).toHaveLength(1);
  expect(state().redo()).toBe(true);
  expect(positions()).toEqual(original);
  expect(pasteRow(state().draft,state().draft.rows[0]).spec.boardMount).toBeUndefined();
  state().updateRow('shelf',{ spec: { widthMm:800 } });
  expect(positions().map(p => p.x)).toEqual([0,-408,408]);
  const saved = studioDraftSchema.parse(JSON.parse(JSON.stringify(state().draft)));
  const prior = nesting();
  const full = compileStudioDraftToOrderPlan(saved,{orderId:'mount'});
  expect(full.rows.map(r => r.placements3D[0].positionMm)).toEqual(positions());
  state().loadDraft(saved);
  expect(nesting()).toEqual(prior);
  const right = saved.rows[2].studioRowId;
  state().deleteRows([right]);
  expect(plan().dfm.status).toBe('BLOCKED');
  expect(plan().rows[0].dfmIssues.some(i => i.anchor.field === 'boardMount')).toBe(true);
  state().addRow(panel(420,900,'replacement'));
  expect(plan().dfm.status).toBe('BLOCKED');
  const repair = startingMount(state().draft.rows, 'shelf');
  repair.mount.right = 'replacement';
  const next = prepareMount(state().draft,repair);
  expect(state().replaceBoardPanels(next.sources,next.results,'mount')).toBe(true);
  expect(plan().dfm.status).not.toBe('BLOCKED');
  expect(positions()[2].x).toBe(408);
});

it('keeps mounted boards together in active and whole-order 3D, with a top, extra shelf and door', () => {
  const { state } = setup();
  for (const row of [panel(420,900,'left'),panel(130,240,'other'),panel(420,900,'right'),
    panel(780,500,'top'),panel(730,896,'door'),panel(700,380,'base')]) state().addRow(row);
  const form = startingMount(state().draft.rows,'shelf');
  form.generate = false;
  form.mount = { left:'left',right:'right',elevationMm:450,setbackMm:20,top:'top',door:'door',
    shelves:[{id:'base',elevationMm:0}] };
  const { sources, results } = prepareMount(state().draft,form);
  expect(state().replaceBoardPanels(sources,results,'mount')).toBe(true);
  expect(mountFor(state().draft.rows,'door')?.anchor).toBe('shelf');
  const plan = state().compiledPlan;
  const pos = (id:string) => plan.rows.find(r=>r.studioRowId===id)!.placements3D[0].positionMm;
  expect(pos('top')).toEqual({x:0,y:908,z:-210});
  expect(pos('door')).toEqual({x:0,y:450,z:8});
  expect(pos('base')).toEqual({x:0,y:8,z:-210});
  for (const scope of ['active_row','whole_order'] as const) {
    const scene = buildStudioScene(plan,{draft:state().draft,scope,activeRowId:'right'});
    expect(scene.rowGroups).toHaveLength(scope === 'active_row' ? 6 : 7);
    const groups = scene.rowGroups.filter(g=>g.userData.studioRowId !== 'other');
    expect(new Set(groups.map(g => g.position.x)).size).toBe(1);
    disposeThreeHierarchy(scene.scene);
  }
});

it('rejects interference, invalid extents, reused parts and locked panels without touching the draft', () => {
  const { state, start } = setup();
  state().addRow(panel(700,400,'other'));
  state().addRow({ ...panel(700,400,'locked'), locked:true });
  const snapshot = JSON.stringify(state().draft);
  for (const patch of [
    {elevationMm:-1}, {elevationMm:890}, {top:'other'}, {door:'shelf'}, {door:'locked'},
    {shelves:[{id:'other',elevationMm:460}]}, {setbackMm:NaN},
  ]) {
    expect(() => prepareMount(state().draft,{...start,mount:{ ...start.mount,...patch }})).toThrow();
    expect(JSON.stringify(state().draft)).toBe(snapshot);
  }
});

it('copies a machined shelf into a distinct editable part with a stable attachment after reopen', () => {
  const {state,start} = setup();
  start.mount.shelves = [{ id: '', elevationMm: 200 }];
  const {sources,results} = prepareMount(state().draft,start);
  expect(state().replaceBoardPanels(sources,results,'mount')).toBe(true);
  const draft = studioDraftSchema.parse(JSON.parse(JSON.stringify(state().draft)));
  state().loadDraft(draft);
  const copy = state().draft.rows[3];
  expect(copy.spec.boardMount).toBeUndefined();
  expect(copy.spec.boardOriginMm).not.toEqual(draft.rows[0].spec.boardOriginMm);
  expect(mountFor(draft.rows,copy.studioRowId)?.anchor).toBe('shelf');
  expect(state().compiledPlan.rows[3].placements3D[0].positionMm.y).toBe(208);
  expect(state().compiledPlan.rows[3].bomItems[0].cncOps).toEqual(state().compiledPlan.rows[0].bomItems[0].cncOps);
  expect(state().compiledPlan.dfm.status).not.toBe('BLOCKED');
});
