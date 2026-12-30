import { expect, it } from 'vitest';
import {
  studioDraftSchema, buildParametricFurnitureAssembly, parametricFurnitureConfigSchema,
  solveParametricAssembly, type ParametricAssemblySpec,
} from '@warehouse-os/wood-engine';
import { createEmptyFreeEntryDraft } from '@/app/admin/wood-industry/studio-preview/preview-drafts';
import { assemblyOf, boardBody, bodyDefaults, createBoardBody } from './board-furniture';
import { readLayout, rebuildLayout, validateUnit, type Layout } from './board-units';
import { createStudioStore } from './studio-store';
import { studioPlanToWizardNestingParts } from './studio-wizard-adapter';

const mixed: Layout = { rack: false, bays: [
  { id:'base',kind:'drawers',count:3,shelves:0 },
  { id:'second',kind:'door',count:2,shelves:2 },
] };

it('builds a standalone drawer unit with full boxes and three slide pairs', () => {
  const draft = createEmptyFreeEntryDraft('drawer-unit');
  const row = createBoardBody(bodyDefaults('UNIT',16),draft);
  expect(boardBody(row)).toBe(true);
  validateUnit(row,draft);
  const spec = assemblyOf(row);
  expect(spec.parts.filter(p => p.semanticRole.startsWith('DRAWER_'))).toHaveLength(18);
  const slides = spec.parts.filter(p => p.sku === 'HW-DRAWER-SLIDE-PAIR');
  expect(slides).toHaveLength(3);
  expect(slides.every(p=>p.isHardwareAccessory && !p.sheetNestable)).toBe(true);
  expect(spec.parts.filter(p=>p.semanticRole==='DRAWER_BOTTOM').map(p=>p.dimsMm.thicknessMm)).toEqual([8,8,8]);
  expect(spec.parts.find(p=>p.partKey==='zone-base-drawer-1-front')!.localTransformMm.yMm).toBeGreaterThan(116);
});

it.each(['COFFEE_BAR','ISLAND','UNIT'] as const)('resizes %s with a divider, shelf bay and drawers, preserving materials and stable IDs', kind => {
  const draft = createEmptyFreeEntryDraft('mixed-body');
  const row = createBoardBody({ ...bodyDefaults(kind,16), length: 1800 },draft);
  const state = createStudioStore({ ...draft,rows:[row] }).getState;
  const current = () => state().draft.rows[0];
  const before = state().compiledPlan.rows[0].bomItems;
  const layout = { ...mixed,rack:kind==='COFFEE_BAR' };
  const {spec} = rebuildLayout(current(),draft,layout);
  validateUnit({...row,spec:{...spec}},draft);
  state().updateParametricAssembly(row.studioRowId,()=>spec);
  expect(readLayout(current())).toEqual(layout);
  function verify(body: ParametricAssemblySpec, span: number) {
    const solved=solveParametricAssembly(body);
    const part=(key:string)=>solved.parts.find(p=>p.partKey===key)!;
    const divider=part('divider-bay-second');
    expect(divider.localTransformMm.xMm).toBe(0);
    const shelf=part('shelf-bay-second-1');
    expect(shelf.worldBoxDimsMm.widthMm).toBe(span);
    expect(shelf.localTransformMm.xMm).toBe(span/2+8);
    expect(shelf.localTransformMm.yMm).toBeLessThan(part('shelf-bay-second-2').localTransformMm.yMm);
    expect(shelf.localTransformMm.zMm-shelf.worldBoxDimsMm.depthMm/2)
      .toBeCloseTo(solved.parts.find(p=>p.semanticRole==='BACK')!.localTransformMm.zMm+8);
    if (kind === 'ISLAND') {
      const side=part('side-left');
      expect(side.localTransformMm.zMm).toBe(120);
      expect(450-side.localTransformMm.zMm-side.worldBoxDimsMm.depthMm/2).toBe(30);
    }
    expect(part('zone-base-drawer-1-front').localTransformMm.xMm).toBe(-span/2-8);
    expect(part('zone-base-drawer-1-side-right').localTransformMm.xMm+8).toBeLessThan(-8);
    if(layout.rack) expect(part('stemware-board-rack').localTransformMm.yMm+16)
      .toBe(part('shelf-display').localTransformMm.yMm-8);
    expect(new Set(body.parts.map(p=>p.partId)).size).toBe(body.parts.length);
  }
  verify(spec,876);
  const after=state().compiledPlan.rows[0].bomItems;
  expect(after).not.toEqual(before);
  expect(state().undo()).toBe(true);
  expect(state().compiledPlan.rows[0].bomItems).toEqual(before);
  expect(state().redo()).toBe(true);
  expect(state().compiledPlan.rows[0].bomItems).toEqual(after);
  const resize=(prior:ParametricAssemblySpec)=>buildParametricFurnitureAssembly({
    ...parametricFurnitureConfigSchema.parse(prior.furnitureConfig),totalLengthMm:1900,
  },prior,draft.workshopStandards?.cabinetCalc).spec;
  const resized=resize(spec);
  verify(resized,926);
  expect(resize(resized).parts).toEqual(resized.parts);
  state().updateParametricAssembly(row.studioRowId,()=>resized);
  const nesting=()=>studioPlanToWizardNestingParts(state().compiledPlan);
  const parts=nesting();
  expect(parts.summary.totalEligiblePhysicalPieces).toBe(resized.parts.filter(p=>!p.isHardwareAccessory).length);
  state().loadDraft(studioDraftSchema.parse(JSON.parse(JSON.stringify(state().draft))));
  expect(nesting()).toEqual(parts);
  expect(assemblyOf(current()).parts.map(p=>p.partId)).toEqual(resized.parts.map(p=>p.partId));
});

it('rejects impossible drawers and deletion of a customized door without mutation', () => {
  const draft=createEmptyFreeEntryDraft('invalid-layout');
  const row=createBoardBody(bodyDefaults('COFFEE_BAR',16),draft);
  const state=createStudioStore({...draft,rows:[row]}).getState;
  state().updateParametricPart(row.studioRowId,'part-zone-base-door-1',{label:'custom'});
  const original=state().draft;
  expect(()=>rebuildLayout(original.rows[0],original,mixed)).toThrow();
  expect(()=>createBoardBody({...bodyDefaults('UNIT',16),height:410,drawers:6},draft)).toThrow();
  expect(state().draft).toBe(original);
});
