'use client';

import * as React from 'react';
import { ChevronDown, ChevronLeft, PencilLine } from 'lucide-react';
import type { CanonicalBomItem, CompiledStudioRow, StaveSpec, StudioColumnRowSpec, StudioRow } from '@warehouse-os/wood-engine';
import { InlineGridOptionCell } from './InlineGridOptionCell';
import { RowExpandedSpecsDrawer } from './RowExpandedSpecsDrawer';
import { StudioNumberInput } from './StudioNumberInput';
import { columnPanel, editColumnPanel } from './column-panel';
import { applyRowOptionPatch, isOptionApplicableToRow, resolveRowOptionTree } from './row-option-helpers';
import { isPartOrLayerLocked, useStudioStore, type StudioDisplayUnit, type StudioStoreState } from './studio-store';
import { formatMmForUnit } from './shorthand-parser';

type Props = {
  row: StudioRow;
  compiled: CompiledStudioRow;
  displayUnit: StudioDisplayUnit;
  visibleOptionCols: readonly string[];
  onDesign: () => void;
};
type PanelProps = Props & { part: CanonicalBomItem; index: number };
const input = 'h-6 w-full min-w-0 rounded border border-[#364857] bg-[#14212b] px-1 text-center text-[11px] text-slate-100 focus:border-teal-300';
const cell = 'border-l border-[#33363e] px-0.5 py-1 text-center text-[11px]';
const fixed = cell + ' sticky z-10 bg-[#172933]';
const dims = ['widthMm', 'heightMm', 'thicknessMm'] as const;

function usePanelFields({ row, part }: Pick<PanelProps, 'row' | 'part'>) {
  const draft = useStudioStore(s => s.draft);
  const updateRow = useStudioStore(s => s.updateRow);
  const panel = React.useMemo(() => columnPanel(row, part), [row, part]);
  const tree = React.useMemo(() => {
    const inherited = { ...row.options };
    if (part.finish) inherited['finish.coating'] = { state: 'VALUE', value: part.finish };
    if (part.grainDirection) inherited['grain.direction'] = { state: 'VALUE', value: part.grainDirection };
    return resolveRowOptionTree({ ...panel, options: { ...inherited, ...panel.options } }, draft);
  }, [panel, draft, part, row]);
  const update: StudioStoreState['updateRow'] = (_, change) =>
    updateRow(row.studioRowId, current => editColumnPanel(current, part, change));
  const changeOption: React.ComponentProps<typeof InlineGridOptionCell>['onChangeOption'] = (key, value) =>
    update(panel.studioRowId, current => applyRowOptionPatch(current, key, value, draft.projectDefaults));
  return { draft, panel, tree, update, changeOption };
}

export function PanelDrawer(props: Omit<PanelProps, 'onDesign'> & { onClose: () => void }) {
  const { draft, panel, tree, update, changeOption } = usePanelFields(props);
  const focus = useStudioStore(s => s.focusPartForEditing);
  const count = useStudioStore(s => s.setColumnStaveCount);
  const model = useStudioStore(s => s.applyPlusChoobModelToRowOrStave);
  return (
    <RowExpandedSpecsDrawer panelOnly row={panel} rowIdx={-1 - props.index} compiled={props.compiled}
      displayUnit={props.displayUnit} visibleOptionCols={props.visibleOptionCols}
      totalColSpan={10 + props.visibleOptionCols.length} resolvedTree={tree}
      projectDefaults={draft.projectDefaults} workshopStandards={draft.workshopStandards}
      onUpdateRow={update} onChangeRowOption={(_, key, value) => changeOption(key, value)}
      onFocusPartForEditing={focus} onSetColumnStaveCount={count} onApplyPlusChoobToFace={model}
      onCloseDrawer={props.onClose} />
  );
}

function PanelRow(props: PanelProps) {
  const { row, part, displayUnit, visibleOptionCols, index } = props;
  const { draft, panel, tree, update, changeOption } = usePanelFields(props);
  const id = part.faceId!;
  const focus = useStudioStore(s => s.focusPartForEditing);
  const updateStave = useStudioStore(s => s.updateColumnStave);
  const active = useStudioStore(s => s.activeRowId === row.studioRowId && s.activeFaceId === id);
  const [expanded, setExpanded] = React.useState(false);
  const staves = ((row.spec as StudioColumnRowSpec).columnSpec as { staves?: StaveSpec[] }).staves;
  const stave = staves?.find(s => s.id === id);
  const name = `${stave ? 'لت' : 'ضلع'} ${(index + 1).toLocaleString('fa-IR')}`;
  const select = () => { if (!active) focus({ rowId: row.studioRowId, faceId: id }); };
  const toggle = () => setExpanded(!expanded);
  const locked = isPartOrLayerLocked(draft, row.studioRowId, id);
  return <>
    <tr data-testid={`column-panel-${id}`} data-ctx-row-id={row.studioRowId} data-ctx-face-id={id}
      onClickCapture={select} onKeyDownCapture={select} className={active ? 'bg-[#154044]' : 'bg-[#162129]'}>
      <td className={fixed + ' right-0'}>
        <button type="button" aria-label={`طرح ${name}`} className="p-1 text-teal-200"
          onClick={props.onDesign}><PencilLine size={13} /></button>
      </td>
      <td className={fixed + ' right-[26px]'}>
        <button type="button" aria-label={`مشخصات کامل ${name}`} aria-expanded={expanded} onClick={toggle}
          disabled={locked} className="p-1 text-teal-200 disabled:opacity-40">
          {expanded ? <ChevronDown size={15} /> : <ChevronLeft size={15} />}
        </button>
      </td>
      <td className={fixed + ' right-[72px]'}>
        <div className="flex items-center gap-1">
          <button type="button" className="shrink-0 text-teal-200" onClick={select}>{name}</button>
          <input key={panel.label} className={input} aria-label={`عنوان ${name}`} placeholder="عنوان" defaultValue={panel.label === name ? "" : panel.label}
            disabled={locked} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
            onBlur={e => {
              const label = e.target.value.trim();
              if (label && label !== panel.label) update(panel.studioRowId, { label });
              else e.target.value = panel.label === name ? '' : panel.label ?? '';
            }} />
        </div>
      </td>
      {dims.map((key, i) => {
        const value = key === 'thicknessMm' ? part.thicknessMm : part.finishedDims[key];
        return <td key={key} className={cell}>
          {stave ? <StudioNumberInput className={input} variant="raw" minExclusive={0} displayUnit={displayUnit}
            aria-label={`${['عرض', 'ارتفاع', 'ضخامت'][i]} ${name}`} value={stave[key]} commitOnChange={false}
            disabled={locked} onCommit={mm => updateStave(row.studioRowId, id, s => ({ ...s, [key]: mm }))} />
            : <output dir="ltr" title="محاسبه از ابعاد ستون">{formatMmForUnit(value, displayUnit)}</output>}
        </td>;
      })}
      <td className={cell}>
        <StudioNumberInput variant="raw" min={1} integer commitOnChange={false} className={input}
          aria-label={`تعداد ${name}`} value={panel.quantity} disabled={locked || !part.sheetNestable}
          title={part.sheetNestable ? 'تعداد در هر ستون' : 'تعداد تابع بلنک یکپارچه است'}
          onCommit={quantity => update(panel.studioRowId, { quantity })} />
      </td>
      {visibleOptionCols.map((key, i) => (
        <td key={key} className={cell}>
          {isOptionApplicableToRow(panel, key) ? <fieldset disabled={locked} className="min-w-0">
            <InlineGridOptionCell row={panel} rowIdx={-1 - index} colIdx={10 + i} optionId={key}
              resolvedTree={tree} displayUnit={displayUnit} projectDefaults={draft.projectDefaults}
              onChangeOption={changeOption} onUpdateRow={update} onToggleExpandDrawer={toggle}/>
          </fieldset> : '—'}
        </td>
      ))}
      <td className={cell + ' whitespace-nowrap text-teal-200'} dir="ltr">
        {formatMmForUnit(part.cutDims.widthMm, displayUnit)} × {formatMmForUnit(part.cutDims.heightMm, displayUnit)}
      </td>
      <td colSpan={2} className={cell}>
        <button type="button" onClick={props.onDesign} className="text-teal-200">ویرایش طرح</button>
      </td>
    </tr>
    {expanded && !locked && <PanelDrawer {...props} onClose={() => setExpanded(false)} />}
  </>;
}

export function ColumnDoorRows(props: Props) {
  return <>{props.compiled.bomItems.filter(p => p.faceId && p.partKind === 'COMPONENT' &&
    p.partKey.startsWith('stave-')).map((part, index) =>
    <PanelRow key={part.partId} {...props} part={part} index={index} />)}</>;
}
