'use client';

import React from 'react';
import type { ParametricAssemblySpec, StaveSpec, StudioRow } from '@warehouse-os/wood-engine';
import { ChevronLeft, Ruler, X } from 'lucide-react';
import { isPartOrLayerLocked, useStudioStore } from './studio-store';
import { readRowDims, useRowDimensionUpdate } from './StudioCommandGrid';
import { StudioNumberInput } from './StudioNumberInput';
import { EdgeChoice, useResizePins } from './ResizePins';
import { interiorDefaults, prepareInterior } from './interior-edit';
import { readLayout, validateUnit } from './board-units';
import type { Edge } from './edge-resize';
import { anchoredSize, resizedPanel } from './edge-resize';
import { panelBox } from './panel-layout';
import { boardOps } from './panel-operations';
import { MaterialPicker } from './MaterialPicker';
import { renderSectionBody, sectionLabels, type InspectorSectionId, getContextSections } from './StudioInspector';

type Page = InspectorSectionId | 'dimensions';
type Props = {
  row: StudioRow;
  faceId: string | null;
  stave: StaveSpec | null;
  part?: ParametricAssemblySpec['parts'][number];
  sections: ReturnType<typeof getContextSections>;
  openInspector?: (id: InspectorSectionId) => void;
};

export function ContextPartEditor({ row, faceId, stave, part, sections, openInspector }: Props) {
  const [page, setPage] = React.useState<Page | null>(null);
  const pins=useResizePins(row);
  const [resizeError,setResizeError]=React.useState('');
  const shelf=part?.semanticRole==='SHELF' && readLayout(row) ? interiorDefaults(row,part.partKey) : undefined;
  const [anchor,setAnchor]=React.useState<{partId:string;edge:Edge}>();
  const fixed=anchor && anchor.partId===part?.partId ? anchor.edge : shelf?.fit.anchor ?? 'LEFT';
  const box=row.kind==='FLAT_PANEL' && !row.spec.panelOutlineMm && !boardOps(row)?.length ? panelBox(row) : null;
  const popup = React.useRef<HTMLDivElement>(null);
  const trigger = React.useRef<HTMLButtonElement | null>(null);
  const store = useStudioStore();
  const resizeRow = useRowDimensionUpdate();
  const id = row.studioRowId;
  const locked = isPartOrLayerLocked(store.draft, id, part?.partId ?? stave?.id);
  const defaults = store.draft.projectDefaults;
  const dims = readRowDims(row);
  const child = part?.dimsMm ?? stave;
  const label = page === 'dimensions' ? 'ابعاد' : page && sectionLabels[page];
  const spec = row.spec as { materialId?: string; materialType?: string };
  const material = part ?? stave;
  const scope = child ? part?.label || stave?.label || 'قطعه' : 'کل ردیف';
  const canPickMaterial = !!child || ['COLUMN', 'FLAT_PANEL', 'CURVE_ARCH', 'PARAMETRIC_ASSEMBLY'].includes(row.kind);
  const close = () => {
    setPage(null);
    trigger.current?.focus({ preventScroll: true });
  };

  React.useLayoutEffect(() => {
    const panel = popup.current;
    const button = trigger.current;
    if (!page || !panel || !button) return;
    const menu = button.closest('[role="menu"]');
    if (!menu) return;
    const position = () => {
      const rect = menu.getBoundingClientRect();
      const w = panel.offsetWidth;
      const x = rect.left >= w + 12 ? rect.left - w - 4 : rect.right + 4;
      panel.style.left = Math.max(8, Math.min(x, innerWidth - w - 8)) + 'px';
      panel.style.top = Math.max(8, Math.min(button.getBoundingClientRect().top, innerHeight - panel.offsetHeight - 8)) + 'px';
    };
    position();
    panel.focus({ preventScroll: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(position);
    observer?.observe(panel);
    menu.addEventListener('scroll', position);
    window.addEventListener('resize', position);
    return () => {
      observer?.disconnect();
      menu.removeEventListener('scroll', position);
      window.removeEventListener('resize', position);
    };
  }, [page]);

  const button = (key: Page, title: string, icon: React.ReactNode) => (
    <button type="button" role="menuitem" key={key} data-testid={'ctx-section-' + key}
      aria-haspopup="dialog" aria-expanded={page === key} title={title}
      className="flex items-center gap-1 rounded-sm bg-[#30333a] px-1.5 py-1 text-right text-[11px] hover:bg-[#414855] aria-expanded:bg-[#114c86]"
      onClick={e => {
        if (page === key) return close();
        trigger.current = e.currentTarget;
        store.focusPartForEditing({ rowId: id, faceId });
        setPage(key);
      }}>
      {icon}{key === 'dimensions' ? 'ابعاد' : sectionLabels[key]}
      <ChevronLeft size={12} className="mr-auto" />
    </button>
  );

  return <>
    <div className="mt-1 grid grid-cols-2 gap-0.5">
      {button('dimensions', 'ویرایش ابعاد', <Ruler size={12} />)}
      {sections.map(s => button(s.id, s.titleFa, s.icon))}
    </div>
    {page && (
      <div ref={popup} key={page} role="dialog" aria-label={label ?? ''} tabIndex={-1}
        data-testid="ctx-editor" className="fixed z-[230] overflow-y-auto overscroll-contain rounded border border-[#555d68] bg-[#24262b] text-[11px] text-white shadow-2xl outline-none"
        style={{ width: 'min(326px, calc(100vw - 16px))', maxHeight: 'min(440px, calc(100dvh - 16px))', scrollbarWidth: 'thin' }}
        onKeyDown={e => e.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-[#454a54] bg-[#30333a] px-2 py-1">
          <strong className="text-[#7dd3fc]">{label}</strong>
          {(page === 'dimensions' || page === 'options') && <span className="truncate">{scope}</span>}
          <button type="button" aria-label="بستن زیرمنو" data-testid="ctx-editor-close" className="mr-auto p-1 hover:bg-[#454a54]" onClick={close}><X size={14}/></button>
        </div>
        <div className="p-2">
          {locked && <p className="mb-1 text-amber-300">قطعه قفل است</p>}
          <fieldset disabled={locked} className="min-w-0">
            {page==='dimensions' && (box || shelf) && <div className="mb-2">
              {shelf && part ? <EdgeChoice value={fixed} change={edge=>setAnchor({partId:part.partId,edge})}/> : pins.controls}
              {resizeError && <p role="alert" className="text-amber-200">{resizeError}</p>}</div>}
            {page === 'dimensions' ? (['widthMm','heightMm','thicknessMm'] as const).map((field, i) => {
              const value = child ? child[field] : [dims.wMm, dims.hMm, dims.dMm][i];
              const name = child ? ['عرض',shelf?'عمق':'ارتفاع','ضخامت'][i] : [dims.dim1Label, dims.dim2Label, dims.dim3Label][i];
              // lockedWidth controls automatic distribution. Manual edits follow the stave grid.
              const disabled = !child && i === 2 && !dims.isDim3Editable;
              if (disabled && value == null) return null;
              return <label key={field} className="mb-1 flex items-center gap-2">
                <span className="flex-1">{name}</span>
                <StudioNumberInput value={value} minExclusive={0} displayUnit={store.displayUnit}
                  data-testid={'ctx-dim-' + i} disabled={disabled || locked} commitOnChange={false}
                  className="h-7 w-32 bg-[#181a1f] text-center text-xs"
                  onCommit={mm => {
                    if (mm === value || locked || disabled) return;
                    if (shelf && i<2) {
                      try {
                        const fit={...shelf.fit,anchor:fixed,[i===0?'widthMm':'depthMm']:mm};
                        const result=prepareInterior(row,store.draft,{...shelf,fit});
                        validateUnit({...row,spec:{...result.spec}},store.draft);
                        store.updateParametricAssembly(id,()=>result.spec);
                        setResizeError('');
                      } catch (err) {setResizeError(err instanceof Error ? err.message : 'ابعاد معتبر نیست.');}
                    } else if (part) store.updateParametricPart(id, part.partId, { dimsMm: { [field]: mm } });
                    else if (stave) store.updateColumnStave(id, stave.id, current => ({ ...current, [field]: mm }));
                    else if (box && i<2) {
                      try {
                        const next=anchoredSize(row,i===0?mm:box.widthMm,i===1?mm:box.heightMm,pins.pin,pins.vertical);
                        const updated=resizedPanel(store.draft,row,next,pins.pin,pins.vertical);
                        store.updateRow(id,()=>updated);
                        setResizeError('');
                      } catch (err) {setResizeError(err instanceof Error ? err.message : 'ابعاد معتبر نیست.');}
                    } else resizeRow(row, (['dim1','dim2','dim3'] as const)[i], mm);
                  }} />
                <span dir="ltr">{store.displayUnit}</span>
              </label>;
            }) : page === 'options' && canPickMaterial ? (
              <MaterialPicker inline compact data-testid="ctx-material" disabled={locked}
                valueMaterialId={material?.materialId ?? spec.materialId ?? defaults?.materialId}
                valueMaterialType={material?.materialType ?? spec.materialType ?? defaults?.materialType}
                requiredThicknessMm={child?.thicknessMm ?? (row.kind === 'FLAT_PANEL' ? dims.dMm : defaults?.thicknessMm)}
                onChange={profile => {
                  const patch = { materialId: profile.id, materialType: profile.nameFa };
                  if (part) store.updateParametricPart(id, part.partId, patch);
                  else if (stave) store.updateColumnStave(id, stave.id, current => ({ ...current, ...patch }));
                  else store.updateRow(id, current => ({ ...current, spec: { ...current.spec, ...patch } }));
                }} />
            ) : renderSectionBody(page)}
          </fieldset>
          {page !== 'dimensions' && openInspector && <button type="button" className="mt-2 w-full border-t border-[#454a54] pt-1 text-[#7dd3fc]"
            data-testid="ctx-editor-inspector" onClick={() => openInspector(page)}>باز کردن در پنل مشخصات</button>}
        </div>
      </div>
    )}
  </>;
}
