'use client';

import * as React from 'react';
import { Redo2, Undo2, X } from 'lucide-react';
import { ignoreStudioKey } from './use-row-editing';

type History = {
  canUndo: boolean; canRedo: boolean;
  undo: () => void; redo: () => void;
};

export const sidebarStyle = 'flex min-h-0 shrink-0 flex-col gap-3 overflow-y-auto border-l border-sidebar-border bg-sidebar p-3 text-xs text-slate-100 [--sidebar:#142430] [--sidebar-border:#304550] [color-scheme:dark] max-sm:max-h-[46%] sm:w-56';
export const commandBar = 'flex min-h-12 flex-wrap items-center justify-between gap-1 border-b border-[#304550] bg-[#13232e] px-2 py-1 text-xs';
const control = 'inline-flex h-8 items-center justify-center gap-1.5 rounded-md px-2 font-medium text-teal-100 enabled:hover:bg-teal-300/15 disabled:text-slate-500';

export function HistoryButtons({canUndo,canRedo,undo,redo}:History) {
  return <div role="group" aria-label="تاریخچه" className="flex items-center rounded-lg border border-[#395160] bg-[#1b303d] p-0.5">
    <button type="button" data-testid="board-undo" title="واگرد (Ctrl+Z)" aria-label="واگرد"
      disabled={!canUndo} onClick={undo} className={control}><Undo2 size={16}/><span className="max-md:hidden">واگرد</span></button>
    <button type="button" data-testid="board-redo" title="انجام دوباره (Ctrl+Y)" aria-label="انجام دوباره"
      disabled={!canRedo} onClick={redo} className={control}><Redo2 size={16}/><span className="max-md:hidden">انجام دوباره</span></button>
  </div>;
}

export function PreviewBar({title,history,close,children}:{title:string;history:History;close:()=>void;children?:React.ReactNode}) {
  return <div className={commandBar}>
    <HistoryButtons {...history}/>
    <strong className="me-auto px-2 text-teal-100 max-sm:hidden">{title}</strong>
    {children}
    <button type="button" className={control} onClick={close} title="Esc"><X size={15}/><span className="max-sm:sr-only">انصراف</span></button>
  </div>;
}

// Keep unfinished edits out of the project stack. A drag or continuous numeric edit
// shares a group so that one undo restores the value before the gesture.
export function usePreviewHistory<T extends object>(initial:T) {
  const [stack,set] = React.useState<{past:T[];now:T;future:T[];group?:string}>(
    {past:[],now:initial,future:[]});
  function update(patch:Partial<T>,group?:string) {
    set(s=>{
      if ((Object.keys(patch) as (keyof T)[]).every(k=>Object.is(s.now[k],patch[k]))) return s;
      return {past:group && group===s.group?s.past:[...s.past.slice(-127),s.now],
        now:{...s.now,...patch},future:[],group};
    });
  }
  const undo = React.useCallback(()=>set(s=>!s.past.length?s:{
    past:s.past.slice(0,-1),now:s.past[s.past.length-1]!,future:[s.now,...s.future],
  }),[]);
  const redo = React.useCallback(()=>set(s=>!s.future.length?s:{
    past:[...s.past,s.now],now:s.future[0]!,future:s.future.slice(1),
  }),[]);
  React.useEffect(()=>{
    function key(e:KeyboardEvent) {
      if (ignoreStudioKey(e) || !(e.ctrlKey || e.metaKey)) return;
      if (e.code!=='KeyZ' && e.code!=='KeyY') return;
      e.preventDefault();
      if (e.shiftKey || e.code==='KeyY') redo(); else undo();
    }
    window.addEventListener('keydown',key);
    return ()=>window.removeEventListener('keydown',key);
  },[undo,redo]);
  return {state:stack.now,update,undo,redo,canUndo:!!stack.past.length,canRedo:!!stack.future.length};
}
