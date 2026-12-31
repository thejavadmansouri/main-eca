'use client';

import * as React from 'react';
import { boardPanelRole } from '@warehouse-os/wood-engine';
import { BoardMateDialog } from './BoardMate';
import { GuideDialog } from './DesignControls';
import { boardRegion, combinePanels, regionPath } from './panel-boolean';
import { panelAngle, panelBox, rotatedBox } from './panel-layout';
import { pairContact, panelPairActions } from './piece-pair';
import type { PairContext } from './pair-relation-helpers';
import { useStudioStore } from './studio-store';

export function boardPair(ctx: PairContext) {
  return ctx.category === 'STANDALONE_ROW_PAIR' && [ctx.rowA,ctx.rowB].some(r =>
    boardPanelRole(r.spec) || r.spec.boardMate || r.spec.boardMount || r.spec.boardOriginMm);
}

type FlatPair = Extract<PairContext,{category:'STANDALONE_ROW_PAIR'}>;
type Union = NonNullable<ReturnType<typeof panelPairActions>['union']>;
const button = 'rounded-md border border-slate-600 px-2 py-1.5 text-xs hover:border-sky-400 aria-pressed:bg-sky-800';

function MergePreview({ctx,union,close,done}: {
  ctx: FlatPair; union: Union; close: () => void; done: () => void;
}) {
  const draft = useStudioStore(s => s.draft);
  const [position,setPosition] = React.useState<'current'|'right'|'below'>('current');
  const result = React.useMemo(() => {
    const {left,right,first:a,second:b} = union;
    const offset = position === 'current' ? {x:0,y:0} : {
      x:a.x-b.x+(position === 'right' ? a.widthMm : 0),
      y:a.y-b.y+(position === 'below' ? a.heightMm : 0),
    };
    return combinePanels(draft,left,right,'union',offset);
  },[draft,union,position]);
  const row = result.rows[0];
  const box = row && panelBox(row);
  const bounds = box && rotatedBox(box,panelAngle(row));
  function apply() {
    if (!box || result.rows.length !== 1 ||
        !useStudioStore.getState().replaceBoardPanels([ctx.rowA,ctx.rowB],result.rows))
      throw Error('ادغام ممکن نیست. قطعه‌ها را دوباره انتخاب کنید.');
    done();
  }
  return <GuideDialog title="ادغام دو قطعه" submitLabel="تبدیل به یک قطعه" disabled={!box} close={close} apply={apply}>
    <p>در فهرست برش یک قطعه با مشخصات A جایگزین این دو قطعه می‌شود.</p>
    {union.canAlign && <div className="flex flex-wrap gap-2">
      {(['current','right','below'] as const).map((key,i) =>
        <button type="button" key={key} data-testid={'merge-'+key} className={button}
          aria-pressed={position === key} onClick={() => setPosition(key)}>
          {['جای فعلی','کنار هم','زیر هم'][i]}
        </button>)}
    </div>}
    {bounds && box && <figure className="rounded-lg bg-slate-950 p-4 text-center">
      <svg viewBox={[bounds.x,bounds.y,bounds.widthMm,bounds.heightMm].join(' ')}
        className="mb-3 h-40 w-full" aria-label="مرز قطعه پس از ادغام">
        <path d={regionPath(boardRegion(row,box))} fillRule="evenodd" fill="#206558" stroke="#5eead4" vectorEffect="non-scaling-stroke"/>
      </svg>
      <figcaption dir="ltr">{box.widthMm} × {box.heightMm} mm</figcaption>
    </figure>}
    {result.error && <p role="alert" className="text-amber-200">{result.error}</p>}
  </GuideDialog>;
}

export function PiecePairActions({ctx,done}: {ctx: PairContext; done?: (id:string) => void}) {
  const draft = useStudioStore(s => s.draft);
  const [reverse,setReverse] = React.useState(false);
  const [merge,setMerge] = React.useState(false);
  const info = React.useMemo(() => pairContact(draft,ctx),[draft,ctx]);
  const actions = React.useMemo(() => ctx.category === 'STANDALONE_ROW_PAIR' ?
    panelPairActions(draft,ctx.rowA,ctx.rowB,reverse) : undefined,[draft,ctx,reverse]);
  const mate = actions?.mate;
  const contact = info?.contact;
  const groove = ctx.category === 'PARAMETRIC_PAIR' && ctx.existingJoint?.kind === 'GROOVE' ? ctx.existingJoint : null;
  if (!info && !mate && !actions?.union && !boardPair(ctx)) return null;
  return <div className="mb-2 space-y-2 rounded border border-slate-600 bg-[#172531] p-2 text-xs leading-5">
    {info && <div role="status" data-testid="pair-contact">
      {contact ? <>
        <div className="text-sky-200">{info.wallFirst ? 'دیواره' : 'طبقه'} {info.source} در {info.wallFirst ? 'طبقه' : 'دیواره'} {info.source === 'A' ? 'B' : 'A'}</div>
        <strong>عمق ورود <bdi>{contact.insertionMm} mm</bdi></strong>
        {contact.gapMm > 0 ? <> · فاصله <bdi>{contact.gapMm} mm</bdi></> : !contact.insertionMm && ' · تماس سطحی'}
      </> : 'دو سطح روبه‌روی هم در یک مونتاژ قرار ندارند.'}
      {groove && <div>ورود تنظیم‌شده در شیار <bdi>{groove.grooveEngagementMm ?? 0} mm</bdi></div>}
    </div>}
    {mate && <div className="flex flex-wrap items-center gap-2">
      <BoardMateDialog key={mate.source.studioRowId} row={mate.source} host={mate.host} show={id => done?.(id)}/>
      {mate.canReverse && <button type="button" className={button} data-testid="pair-reverse"
        onClick={() => setReverse(!reverse)}>تغییر جهت ورود</button>}
      {mate.canReverse && <span className="text-slate-300">{boardPanelRole(mate.source.spec) === 'SHELF' ? 'طبقه در دیواره' : 'دیواره در طبقه'}</span>}
    </div>}
    {actions?.union && ctx.category === 'STANDALONE_ROW_PAIR' && <>
      <button type="button" className={button} data-testid="pair-merge" onClick={() => setMerge(true)}>ادغام به یک قطعه</button>
      {merge && <MergePreview ctx={ctx} union={actions.union} close={() => setMerge(false)} done={() => done?.(ctx.rowA.studioRowId)}/>}
    </>}
    {!info && !mate && !actions?.union && <p>برای این دو قطعه ادغام یا اتصال مستقل در دسترس نیست.</p>}
  </div>;
}
