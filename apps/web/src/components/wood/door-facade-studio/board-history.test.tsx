import * as React from 'react';
import { act, cleanup, fireEvent, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createEmptyFreeEntryDraft } from '@/app/admin/wood-industry/studio-preview/preview-drafts';
import { PanelCanvas } from './PanelCanvas';
import { usePreviewHistory } from './BoardControls';
import { makePanel } from './panel-layout';
import { useStudioStore } from './studio-store';

vi.mock('./StudioViewer3DLazy', () => ({StudioViewer3DLazy: () => null}));
const previous = useStudioStore.getState();
const state = useStudioStore.getState;
const noop = () => {};
beforeEach(()=>{
  vi.stubGlobal('ResizeObserver',class {observe(){} disconnect(){}});
  Object.defineProperty(SVGSVGElement.prototype,'getScreenCTM',{value:()=>({a:1}), configurable:true});
  state().loadDraft(createEmptyFreeEntryDraft('board-undo'));
});
afterEach(()=>{
  cleanup();
  useStudioStore.setState(previous);
  Reflect.deleteProperty(SVGSVGElement.prototype,'getScreenCTM');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('keeps the actual SVG pieces and restored selection synchronized with undo and redo',()=>{
  const errors=vi.spyOn(console,'error');
  const ui=render(<PanelCanvas title="test" rename={noop} home={noop} advanced={noop} nest={noop}
    save={noop} saving={false} saved={false} error={null}/>);
  const check=(n:number)=>{
    expect(state().draft.rows).toHaveLength(n);
    expect(ui.queryAllByTestId('board-panel')).toHaveLength(n);
    expect(ui.queryAllByTestId('rotate-handle')).toHaveLength(n?1:0);
    expect(state().selectedRowIds).toEqual(n?[state().activeRowId]:[]);
  };
  for(const x of [0,500]){
    const panel=makePanel({x,y:0,widthMm:400,heightMm:250});
    act(()=>{
      state().addRow(panel);
      state().setSelectedRows([panel.studioRowId]);
    });
  }
  check(2);
  fireEvent.click(ui.getByTestId('board-undo'));check(1);
  fireEvent.keyDown(window,{ctrlKey:true,code:'KeyZ',key:'ظ'});check(0);
  fireEvent.click(ui.getByTestId('board-redo'));check(1);
  fireEvent.keyDown(window,{ctrlKey:true,shiftKey:true,code:'KeyZ',key:'Z'});check(2);
  fireEvent.keyDown(window,{key:'Delete',code:'Delete'});
  fireEvent.keyDown(window,{ctrlKey:true,code:'KeyZ',key:'z'});check(2);
  expect(errors.mock.calls.some(c=>String(c[0]).includes('same key'))).toBe(false);
});

it('keeps the preview history local, groups a drag and discards stale redo after an edit',()=>{
  const {result}=renderHook(()=>usePreviewHistory({x:0,angle:12}));
  act(()=>{
    result.current.update({x:1},'drag');
    result.current.update({x:80},'drag');
  });
  fireEvent.keyDown(window,{ctrlKey:true,code:'KeyZ'});
  expect(result.current.state.x).toBe(0);
  fireEvent.keyDown(window,{ctrlKey:true,code:'KeyY'});
  expect(result.current.state.x).toBe(80);
  act(()=>result.current.undo());
  act(()=>result.current.update({angle:45}));
  expect(result.current.canRedo).toBe(false);
  expect(state().undoStack).toHaveLength(0);
});

it('keeps selection distinct from rectangle drawing and exposes one shortcut per shape',()=>{
  const ui=render(<PanelCanvas title="test" rename={noop} home={noop} advanced={noop} nest={noop}
    save={noop} saving={false} saved={false} error={null}/>);
  const board=ui.getByTestId('drawing-board');
  expect(ui.getAllByRole('button',{name:'دایره'})).toHaveLength(1);
  expect(ui.getByTestId('board-rectangle').getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(ui.getByTestId('board-select'));
  expect(ui.getByTestId('board-select').getAttribute('aria-pressed')).toBe('true');
  expect(board.style.cursor).toBe('default');
  fireEvent.click(ui.getByTestId('board-rectangle'));
  expect(board.style.cursor).toBe('crosshair');
  expect(state().draft.rows).toHaveLength(0);
});

it('returns to the same board window and mode from the cutting view',()=>{
  const panel=makePanel({x:0,y:0,widthMm:420,heightMm:210});
  act(()=>state().addRow(panel));
  const nest=vi.fn();
  const props={title:'test',rename:noop,home:noop,advanced:noop,nest,save:noop,saving:false,saved:false,error:null};
  const ui=render(<PanelCanvas {...props}/>);
  fireEvent.click(ui.getByLabelText('بزرگ‌نمایی'));
  fireEvent.click(ui.getByTestId('board-magnet'));
  const viewBox=ui.getByTestId('drawing-board').getAttribute('viewBox');
  fireEvent.click(ui.getByTestId('board-view-3D'));
  fireEvent.click(ui.getByTestId('preview-tab-nesting'));
  ui.unmount();
  const reopened=render(<PanelCanvas {...props} initialViewport={nest.mock.calls[0][0]}/>);
  expect(reopened.getByTestId('board-view-3D').getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(reopened.getByTestId('board-view-2D'));
  expect(reopened.getByTestId('drawing-board').getAttribute('viewBox')).toBe(viewBox);
  expect(reopened.getByTestId('board-magnet').getAttribute('aria-pressed')).toBe('false');
});
