import * as React from 'react';
import { act,cleanup,fireEvent,render,screen } from '@testing-library/react';
import { afterEach,beforeEach,expect,it,vi } from 'vitest';
import { createEmptyFreeEntryDraft } from '@/app/admin/wood-industry/studio-preview/preview-drafts';
import { DrawerCommand } from './DrawerCommand';
import { assemblyOf,bodyDefaults,createBoardBody } from './board-furniture';
import { interiorDefaults,prepareInterior } from './interior-edit';
import { useStudioStore } from './studio-store';

vi.mock('./LiveModelPreview',()=>({default:()=>null}));
const state=useStudioStore.getState;
const original=state();
const id=screen.getByTestId;
const click=(key:string)=>fireEvent.click(id(key));
const count=(n:number)=>fireEvent.change(id('drawer-total'),{target:{value:String(n)}});
const drawers=(index=0)=>assemblyOf(state().draft.rows[index]!).parts.filter(p=>p.semanticRole==='DRAWER_FRONT');

beforeEach(()=>{
  Object.defineProperty(HTMLDialogElement.prototype,'showModal',{
    configurable:true,value:function(this:HTMLDialogElement){this.open=true;},
  });
  state().loadDraft(createEmptyFreeEntryDraft('drawer-command'));
});
afterEach(()=>{
  cleanup();
  useStudioStore.setState(original);
  Reflect.deleteProperty(HTMLDialogElement.prototype,'showModal');
});

it('creates drawers from an empty project and adds one in the same full bay without any space markers',()=>{
  render(<DrawerCommand/>);
  click('drawer-command');
  count(3);
  click('guided-apply');
  const before=drawers();
  expect(before).toHaveLength(3);
  click('drawer-command');
  expect((id('drawer-total') as HTMLSelectElement).value).toBe('4');
  click('guided-apply');
  expect(state().draft.rows).toHaveLength(1);
  expect(drawers()).toHaveLength(4);
  expect(drawers()[0]!.partId).toEqual(before[0]!.partId);
  act(()=>state().undo());
  expect(drawers()).toHaveLength(3);
  act(()=>state().redo());
  expect(drawers()).toHaveLength(4);
});

it('keeps invalid dimensions out of the draft and installs the case in the selected shelf gap',()=>{
  const body=createBoardBody({...bodyDefaults('UNIT',16),drawers:0,doors:0},state().draft);
  state().addRow(body);
  const row=state().draft.rows[0]!;
  const {spec,selected}=prepareInterior(row,state().draft,interiorDefaults(row));
  state().updateParametricAssembly(row.studioRowId,()=>spec);
  state().focusPartForEditing({rowId:row.studioRowId,faceId:'part:'+selected!.partId+':FRONT'});
  const before=state().draft;
  render(<DrawerCommand compact/>);
  click('drawer-command');
  count(6);
  expect((id('guided-apply') as HTMLButtonElement).disabled).toBe(true);
  expect(state().draft).toBe(before);
  count(2);
  click('guided-apply');
  expect(state().draft.rows[1]?.boardSupport?.partKey).toBe(selected!.partKey);
  expect(drawers(1)).toHaveLength(2);
  expect(state().compiledPlan.dfm.status).not.toBe('BLOCKED');
});
