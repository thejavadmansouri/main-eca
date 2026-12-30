'use client';

import * as React from 'react';
import { PencilLine } from 'lucide-react';
import type { CompiledStudioRow, StaveSpec, StudioColumnRowSpec, StudioRow } from '@warehouse-os/wood-engine';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { PanelDrawer } from './ColumnDoorRows';
import { HistoryButtons } from './BoardControls';
import { InspectorFaceCanvasTab, listColumnFaces } from './InspectorFaceCanvasTab';
import { InspectorOptionsTab } from './InspectorOptionsTab';
import { Stage2DBlueprintSvg } from './Stage2DBlueprintSvg';
import { StudioNumberInput } from './StudioNumberInput';
import { formatMmForUnit } from './shorthand-parser';
import { isPartOrLayerLocked, useStudioStore, type StudioDisplayUnit } from './studio-store';

type Props = {
  row: StudioRow;
  compiled?: CompiledStudioRow;
  displayUnit: StudioDisplayUnit;
};

const dimensions = [
  ['widthMm', 'عرض'],
  ['heightMm', 'ارتفاع'],
  ['thicknessMm', 'ضخامت'],
] as const;
const choice = 'rounded-md border border-slate-600 px-2 py-1.5 text-xs text-slate-200 hover:border-teal-300 aria-pressed:border-teal-300 aria-pressed:bg-teal-400/15 aria-pressed:text-teal-100';
const number = new Intl.NumberFormat('fa-IR');

export function ColumnFaceEditor({ row, compiled, displayUnit, open, setOpen, showTrigger = true }: Props & {
  showTrigger?: boolean;
  open: boolean;
  setOpen: (open: boolean) => void;
}) {
  const faces = React.useMemo(() => listColumnFaces(row), [row]);
  const spec = (row.spec as StudioColumnRowSpec).columnSpec as { staves?: StaveSpec[] };
  const unit = spec?.staves ? 'لت' : 'ضلع';
  const rowId = row.studioRowId;
  const faceId = useStudioStore(s => s.activeRowId === rowId ? s.activeFaceId : null);
  const focus = useStudioStore(s => s.focusPartForEditing);
  const current = faces.find(f => f.faceId === faceId)
    ?? (faceId?.match(/^F\d+$/) ? faces[Number(faceId.slice(1)) - 1] : undefined)
    ?? faces[0];

  React.useEffect(() => {
    if (open && current?.faceId !== faceId) setOpen(false);
  }, [open, current?.faceId, faceId, setOpen]);

  if (!current) return null;
  return (
    <Dialog open={open} onOpenChange={next => {
      if (next) focus({ rowId, faceId: current.faceId });
      setOpen(next);
    }}>
      {showTrigger && <DialogTrigger asChild>
        <button type="button" data-testid={`edit-column-faces-${rowId}`} onClick={e => e.stopPropagation()}
          aria-label={`ویرایش ${number.format(faces.length)} ${unit}`}
          title={`ویرایش ${number.format(faces.length)} ${unit}`}
          className="flex h-6 shrink-0 items-center justify-center gap-0.5 rounded border border-teal-400/35 bg-teal-400/10 px-1 py-1 text-[10px] font-medium text-teal-200 hover:bg-teal-400/20">
          <PencilLine size={11}/> {number.format(faces.length)} {unit}
        </button>
      </DialogTrigger>}
      {open && (
        <DialogContent dir="rtl" data-testid="column-face-editor"
          className="dark h-[min(760px,90dvh)] gap-3 overflow-hidden border-slate-700 bg-[#12212d] p-3 text-slate-100 [color-scheme:dark] sm:max-w-5xl"
          onClick={e => e.stopPropagation()}
          onKeyDown={e => {
            e.stopPropagation();
            if (e.defaultPrevented || !(e.ctrlKey || e.metaKey) || e.altKey ||
                (e.target as HTMLElement).closest('input, textarea, [contenteditable=true]')) return;
            if (e.code !== 'KeyZ' && e.code !== 'KeyY') return;
            e.preventDefault();
            const store = useStudioStore.getState();
            if (e.code === 'KeyY' || e.shiftKey) store.redo();
            else store.undo();
          }}>
          <div className="flex items-center justify-between gap-2 pe-10">
            <DialogTitle className="truncate text-sm">{row.label || 'ستون'} · {unit} {number.format(faces.indexOf(current) + 1)}</DialogTitle>
            <DialogDescription className="sr-only">ویرایش مستقل ابعاد، طرح و لبه‌های هر {unit}</DialogDescription>
            <ColumnHistory />
          </div>
          <div role="group" aria-label={`انتخاب ${unit}`} className="flex max-h-28 shrink-0 flex-wrap gap-1.5 overflow-auto p-0.5">
            {faces.map((f, i) => (
              <button type="button" key={f.faceId} data-testid={`column-face-${i}`} className={choice}
                aria-pressed={current.faceId === f.faceId} onClick={() => focus({ rowId, faceId: f.faceId })}>
                {unit} {number.format(i + 1)}
              </button>
            ))}
          </div>
          {current.faceId === faceId && (
            <FaceDetails row={row} compiled={compiled} displayUnit={displayUnit} face={current}
              stave={spec.staves?.find(s => s.id === faceId)} />
          )}
        </DialogContent>
      )}
    </Dialog>
  );
}

function ColumnHistory() {
  const canUndo = useStudioStore(s => s.canUndo());
  const canRedo = useStudioStore(s => s.canRedo());
  const undo = useStudioStore(s => s.undo);
  const redo = useStudioStore(s => s.redo);
  return <HistoryButtons {...{ canUndo, canRedo, undo, redo }} />;
}

function FaceDetails({ row, compiled, displayUnit, face, stave }: Props & {
  face: ReturnType<typeof listColumnFaces>[number];
  stave?: StaveSpec;
}) {
  const [tab, setTab] = React.useState<'design' | 'edges' | 'fields'>('design');
  const rowId = row.studioRowId;
  const id = face.faceId;
  const part = compiled?.bomItems.find(p => p.faceId === id && p.partKind === 'COMPONENT');
  const locked = useStudioStore(s => isPartOrLayerLocked(s.draft, rowId, id));
  const update = useStudioStore(s => s.updateColumnStave);
  const zone = useStudioStore(s => s.activeZoneId);
  const selectZone = useStudioStore(s => s.setActiveZone);
  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(154px,36%)_1fr] gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] md:grid-rows-1">
      <div className="flex min-h-0 min-w-0 flex-col gap-2">
        <fieldset key={id} disabled={locked} className="grid min-w-0 grid-cols-3 gap-2 text-xs text-slate-300">
          {dimensions.map(([key, label]) => {
            const value = key === 'thicknessMm' ? part?.thicknessMm : part?.finishedDims[key] ?? face[key];
            return (
              <label key={key} className="flex min-w-0 flex-col gap-1">{label} ({displayUnit})
                {stave ? (
                  <StudioNumberInput variant="raw" displayUnit={displayUnit} minExclusive={0} commitOnChange={false}
                    data-testid={`face-${key}`} value={stave[key] ?? value ?? 0}
                    className="h-8 w-full rounded border border-slate-600 bg-slate-950/40 text-center text-white"
                    onCommit={mm => update(rowId, id, prev => ({ ...prev, [key]: mm }))} />
                ) : (
                  <output dir="ltr" className="rounded bg-slate-800 py-2 text-center text-white">
                    {value != null ? formatMmForUnit(value, displayUnit) : '—'}
                  </output>
                )}
              </label>
            );
          })}
        </fieldset>
        {locked ? <p className="text-xs text-amber-200">این قطعه قفل است.</p> : !stave && (
          <p className="text-[11px] text-slate-300">ابعاد هر ضلع از هندسهٔ ستون محاسبه می‌شود.</p>
        )}
        <div className="min-h-0 flex-1 overflow-hidden rounded-lg border border-slate-700 bg-[#0b1720]">
          <Stage2DBlueprintSvg key={id} row={row} compiledRow={compiled ?? null} activeFaceId={id}
            activeZoneId={zone} onSelectZone={selectZone} displayUnit={displayUnit} compact fitViewport />
        </div>
      </div>
      <div className="flex min-h-0 flex-col gap-2">
        <div className="grid grid-cols-3 gap-1">
          <button type="button" className={choice} aria-pressed={tab === 'design'} onClick={() => setTab('design')}>طرح و ابزار</button>
          <button type="button" className={choice} aria-pressed={tab === 'fields'} disabled={!part}
            onClick={() => setTab('fields')}>مشخصات درب</button>
          <button type="button" className={choice} aria-pressed={tab === 'edges'} onClick={() => setTab('edges')}>مشخصات و لبه‌ها</button>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain" key={id}>
          <fieldset disabled={locked} className="min-w-0">
            {tab === 'fields' && part && compiled ? (
              <table className="w-full table-fixed border-collapse [&_div.grid]:!grid-cols-1">
                <tbody>
                  <PanelDrawer row={row} compiled={compiled} part={part} displayUnit={displayUnit}
                    index={compiled.bomItems.indexOf(part)} visibleOptionCols={[]} onClose={() => setTab('design')} />
                </tbody>
              </table>
            ) : tab === 'edges' ? <InspectorOptionsTab faceOnly /> : <InspectorFaceCanvasTab singleFace />}
          </fieldset>
        </div>
      </div>
    </div>
  );
}
