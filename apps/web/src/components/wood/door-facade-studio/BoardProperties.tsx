'use client';

import * as React from 'react';
import type { StudioFlatPanelSpec, StudioRow } from '@warehouse-os/wood-engine';
import { InlineGridOptionCell } from './InlineGridOptionCell';
import { BoardHardware } from './BoardHardware';
import { MaterialPicker } from './MaterialPicker';
import { applyRowOptionPatch, resolveRowOptionTree } from './row-option-helpers';
import { StudioNumberInput } from './StudioNumberInput';
import { useStudioStore } from './studio-store';

const input = 'h-8 min-w-0 w-full rounded-md border border-slate-600 bg-[#0e1c25] px-2 text-xs text-slate-100 focus:border-teal-300';

export function BoardProperties({ row, thickness, children }: { row: StudioRow; thickness: number; children?: React.ReactNode }) {
  const draft = useStudioStore(s => s.draft);
  const update = useStudioStore(s => s.updateRow);
  const tree = React.useMemo(() => resolveRowOptionTree(row, draft), [row, draft]);
  const spec = row.spec as StudioFlatPanelSpec;
  const defaults = draft.projectDefaults;
  const id = row.studioRowId;
  const part = useStudioStore(s => s.compiledPlan.rows.find(r => r.studioRowId === id)
    ?.bomItems.find(b => b.partKind === 'COMPONENT'));
  function option(key: string, label: string) {
    return <div className="grid min-w-0 grid-cols-[5rem_1fr] items-center gap-1">
      <span>{label}</span>
      <InlineGridOptionCell row={row} rowIdx={draft.rows.indexOf(row)} colIdx={-1} optionId={key}
        displayUnit="mm" resolvedTree={tree} projectDefaults={defaults} compactCell={false}
        onChangeOption={(optionId, value) => update(id, prev => applyRowOptionPatch(prev, optionId, value, defaults))}/>
    </div>;
  }
  return <div data-testid="board-properties" className="col-span-full grid min-w-0 gap-2 border-t border-[#354955] pt-2">
    {option('spec.productCategory', 'نوع قطعه')}
    {children}
    <div className="grid grid-cols-[1fr_3.5rem] gap-2">
      <label className="grid min-w-0 gap-1">نام قطعه
        <input data-testid="board-name" key={row.label} className={input} defaultValue={row.label ?? ''}
          placeholder="نام قطعه" onKeyDown={e => {
            if (e.key === 'Escape') e.currentTarget.value = row.label ?? '';
            if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
          }} onBlur={e => {
            const name = e.target.value.trim();
            if (name !== (row.label ?? '')) update(id, prev => ({ ...prev, label: name || undefined }));
          }}/>
      </label>
      <label className="grid min-w-0 gap-1">تعداد
        <StudioNumberInput variant="raw" data-testid="board-quantity" className={input + ' text-center'}
          min={1} integer commitOnChange={false} value={row.quantity}
          onCommit={quantity => { if (Number.isSafeInteger(quantity) && quantity > 0) update(id, { quantity }); }}/>
      </label>
    </div>
    <MaterialPicker compact label="جنس ورق" data-testid="board-material"
      requiredThicknessMm={thickness} valueMaterialId={spec.materialId ?? defaults.materialId}
      valueMaterialType={spec.materialType ?? defaults.materialType}
      onChange={material => update(id, { spec: { materialId: material.id, materialType: material.nameFa } })}/>
    {option('finish.coating', 'پوشش')}
    {option('finish.ralColor', 'رنگ')}
    {option('grain.direction', 'جهت رگه')}
    {!spec.panelOutlineMm && <BoardHardware key={id} row={row}/>}
    {!spec.panelOutlineMm && <details className="space-y-2 rounded-md border border-slate-600 px-2 py-1.5">
      <summary className="cursor-pointer text-teal-200">لبه و یراق</summary>
      {option('edge.bandsMm', 'نوار PVC')}
      {option('edge.miter', 'فارسی‌بر')}
      {!spec.boardDrilling && tree['hardware.hingeSide']?.effectiveValue !== 'none' && option('hardware.hingeSide', 'سمت لولا')}
      {option('hardware.handleType', 'دستگیره')}
    </details>}
    {part && <div className="flex justify-between text-teal-200" data-testid="board-cut-size">
      <span>برش (mm)</span><span dir="ltr">{part.cutDims.widthMm} × {part.cutDims.heightMm}</span>
    </div>}
  </div>;
}
