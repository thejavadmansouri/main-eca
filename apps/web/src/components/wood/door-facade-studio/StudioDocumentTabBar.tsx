'use client';

import { savedDesign } from './guided-design';
import { DesignEditor } from './GuidedDesign';
import { KitchenDesigner } from './KitchenDesigner';
import { DrawArch } from './DesignControls';
import { centerOf, panelAngle, panelBox, turnPoint } from './panel-layout';
import { shapePanel, combinePanels } from './panel-boolean';
import { pasteSize } from './paste-size';
import * as React from 'react';
import {
  clonePolyarcGeom,
  convertLayerToSurfaceEntry,
  convertShapeDocumentToStudioRow,
  scalePolyarcToBox,
  type ShapeDocumentSpec,
  type StudioFlatPanelSpec,
} from '@warehouse-os/wood-engine';
import {
  ClipboardCopy,
  ClipboardPaste,
  FolderOpen,
  Layers,
  Pencil,
  Plus,
  Shapes,
  Trash2,
  Undo2,
  Redo2,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { CAD_THEME } from './cad-theme';
import {
  OpenProjectTabModal,
  ShapePasteModal,
} from './shape-studio/ShapeStudioModals';
import {
  useShapeStudioStore,
  type PasteShapeOptions,
} from './shape-studio/shape-studio-store';
import { useRowEditing } from './use-row-editing';
import { useStudioStore } from './studio-store';
import { DrawerCommand } from './DrawerCommand';
import { OffsetCommand } from './OffsetCommand';

export interface StudioDocumentTabBarProps {
  commands?: React.ReactNode;
  projectTitle: string;
  className?: string;
}

let mainPasteCounter = 1;

export function StudioDocumentTabBar({
  projectTitle,
  className, commands,
}: StudioDocumentTabBarProps): React.JSX.Element {
  const draft = useStudioStore(s => s.draft);
  const activeRowId = useStudioStore(s => s.activeRowId);
  const isShapeStudioOpen = useStudioStore(s => s.isShapeStudioOpen);
  const setShapeStudioOpen = useStudioStore(s => s.setShapeStudioOpen);

  const tabs = useShapeStudioStore(s => s.tabs);
  const activeTabId = useShapeStudioStore(s => s.activeTabId);
  const clipboard = useShapeStudioStore(s => s.clipboard);

  const strip = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const el = strip.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    el?.scrollIntoView?.({inline:'nearest',block:'nearest'});
  }, [isShapeStudioOpen,activeTabId]);

  React.useEffect(() => {
    function cycle(e: KeyboardEvent) {
      if (e.defaultPrevented || e.key !== 'Tab' || e.ctrlKey || e.altKey || e.metaKey ||
          document.querySelector('dialog[open], [role="dialog"]:not([hidden])')) return;
      const target = e.target;
      if (!(target instanceof HTMLElement) || !strip.current?.getClientRects().length) return;
      if (target !== document.body && !target.matches('canvas, [data-cad-document]')) return;
      if (target !== document.body && !strip.current.closest('[data-testid="door-facade-studio"]')?.contains(target)) return;
      if (!tabs.length) return;
      const index = isShapeStudioOpen ? tabs.findIndex(t=>t.doc.id===activeTabId)+1 : 0;
      const next = (index + (e.shiftKey ? tabs.length : 1)) % (tabs.length+1);
      e.preventDefault();
      if (next) useShapeStudioStore.getState().setActiveTab(tabs[next-1]!.doc.id);
      setShapeStudioOpen(next !== 0);
    }
    window.addEventListener('keydown',cycle);
    return ()=>window.removeEventListener('keydown',cycle);
  },[tabs,activeTabId,isShapeStudioOpen,setShapeStudioOpen]);

  const [pasteModalOpen, setPasteModalOpen] = React.useState(false);
  const [projectModalOpen, setProjectModalOpen] = React.useState(false);

  const activeMainRow = React.useMemo(
    () => draft.rows.find(r => r.studioRowId === activeRowId) ?? null,
    [draft.rows, activeRowId],
  );
  const [guideOpen,setGuideOpen]=React.useState(false);
  const guide=React.useMemo(()=>activeMainRow?.kind==='PARAMETRIC_ASSEMBLY' && !isShapeStudioOpen
    ? savedDesign(activeMainRow.spec) : undefined,[activeMainRow,isShapeStudioOpen]);

  const activeShapeTab = React.useMemo(
    () => tabs.find(t => t.doc.id === activeTabId) ?? tabs[0] ?? null,
    [tabs, activeTabId],
  );

  const edit = useRowEditing({
    disabled: isShapeStudioOpen || guideOpen || pasteModalOpen || projectModalOpen,
    pasteShape: clipboard ? () => setPasteModalOpen(true) : undefined,
  });
  const handleCopy = () => {
    if (isShapeStudioOpen) useShapeStudioStore.getState().copyActiveSelection();
    else edit.copy();
  };
  const pasteRow = !isShapeStudioOpen && edit.canPaste;

  const handleConfirmPaste = React.useCallback(
    (opts: PasteShapeOptions) => {
      const shapeStore = useShapeStudioStore.getState();
      const clip = shapeStore.clipboard;
      if (!clip) {
        setPasteModalOpen(false);
        return;
      }

      if (isShapeStudioOpen) {
        shapeStore.pasteShapeToActiveTab(opts);
        setPasteModalOpen(false);
        return;
      }

      const mainStore = useStudioStore.getState();
      if (opts.op === 'SUBTRACT' || opts.op === 'FRAME') {
        if (activeMainRow?.kind !== 'FLAT_PANEL') return;
        const sp = activeMainRow.spec as StudioFlatPanelSpec;
        const panelW = sp.widthMm ?? 0;
        const panelH = sp.heightMm ?? 0;
        const thickness = sp.thicknessMm ?? mainStore.draft.projectDefaults?.thicknessMm;
        const size = pasteSize(clip, panelW, panelH, opts.placement === 'INSCRIBED');
        if (!size || size.widthMm > panelW || size.heightMm > panelH) {
          window.alert('ابعاد شکل یا پنل را بررسی کنید. برای شکل بزرگ‌تر از حالت محاطی استفاده کنید.');
          return;
        }
        if (!clip.normGeom.closed || !thickness || thickness <= 0 ||
            (opts.depthMode === 'BLIND' && !(opts.blindDepthMm && opts.blindDepthMm > 0 && opts.blindDepthMm < thickness))) {
          window.alert('مسیر بسته و ضخامت معتبر لازم است. عمق برش باید کمتر از ضخامت پنل باشد.');
          return;
        }
        const board = panelBox(activeMainRow);
        if (board && opts.op === 'SUBTRACT') {
          const center = centerOf(board);
          const target = opts.placement === 'FRONT_EDGE'
            ? turnPoint({x:center.x, y:board.y+board.heightMm-size.heightMm/2},center,panelAngle(activeMainRow))
            : center;
          const other = shapePanel({...clip,...size},target,activeMainRow);
          if (!other) {window.alert('مسیر بسته و بدون تقاطع لازم است.');return;}
          other.spec.thicknessMm = thickness;
          other.spec.materialId = sp.materialId ?? mainStore.draft.projectDefaults.materialId;
          const result = combinePanels(mainStore.draft,activeMainRow,other,opts.depthMode==='BLIND'?'pocket':'difference',
            {x:0,y:0},opts.blindDepthMm);
          if (result.error || !mainStore.replaceBoardPanels([activeMainRow],result.rows)) {
            window.alert(result.error || 'قطعه قابل ویرایش نیست.');return;
          }
          setPasteModalOpen(false);
          return;
        }
        const prevSurface = sp.surface ?? {};
        const prevFeatures = prevSurface.faceFeatures ?? [];
        let id: string;
        do {
          id = `cut-${mainPasteCounter++}`;
        } while (prevFeatures.some(f => f.id === id));
        const { feature } = convertLayerToSurfaceEntry({
          id, nameFa: clip.nameFa, op: opts.op, visible: true, locked: false,
          xMm: 0, yMm: 0, rotDeg: 0, ...size,
          depthMode: opts.depthMode, blindDepthMm: opts.blindDepthMm,
          skinMethod: opts.skinMethod, normGeom: clip.normGeom,
        }, sp, panelW / 2, opts.placement === 'FRONT_EDGE' ? size.heightMm / 2 : panelH / 2, thickness);
        if (!feature) {
          window.alert('تبدیل این مسیر به برش ممکن نیست.');
          return;
        }
        mainStore.updateRow(activeMainRow.studioRowId, prev => ({
          ...prev,
          spec: {
            ...prev.spec,
            surface: { ...prevSurface, faceFeatures: [...prevFeatures, feature] },
          },
        }));
        setPasteModalOpen(false);
        return;
      }

      // Otherwise insert a compiled StudioRow from the pasted shape
      const tempDoc: ShapeDocumentSpec = {
        id: `main-paste-${mainPasteCounter++}`,
        titleFa: clip.nameFa,
        kind: opts.op === 'ADD' ? 'HOOD' : 'DOOR_PANEL',
        widthMm: Math.max(200, clip.widthMm),
        depthMm: opts.op === 'ADD' ? 360 : 18,
        heightMm: Math.max(200, clip.heightMm),
        fixedOverallWidth: true,
        lockLeftCabinet: false,
        lockRightCabinet: false,
        canvasShapeName: clip.nameFa,
        canvasGeom: scalePolyarcToBox(clip.normGeom, clip.widthMm, clip.heightMm),
        layers: [
          {
            id: `main-paste-lyr-${mainPasteCounter}`,
            nameFa: clip.nameFa,
            op: opts.op,
            visible: true,
            locked: false,
            xMm: 0,
            yMm: 0,
            widthMm: Math.max(120, clip.widthMm),
            heightMm: Math.max(100, clip.heightMm),
            rotDeg: 0,
            depthMode: opts.depthMode,
            ...(opts.depthMode === 'BLIND' && opts.blindDepthMm
              ? { blindDepthMm: opts.blindDepthMm }
              : {}),
            skinMethod: opts.skinMethod,
            normGeom: clonePolyarcGeom(clip.normGeom),
          },
        ],
      };
      mainStore.addRow(
        convertShapeDocumentToStudioRow(tempDoc, {
          rowId: `shape-paste-${mainPasteCounter++}`,
          rowOrder: mainStore.draft.rows.length,
          thicknessMm: mainStore.draft.projectDefaults?.thicknessMm ?? 18,
        }),
      );
      setPasteModalOpen(false);
    },
    [isShapeStudioOpen, activeMainRow],
  );

  const mainUndo = useStudioStore(s => s.undoStack.length > 0);
  const mainRedo = useStudioStore(s => s.redoStack.length > 0);
  const layer = activeShapeTab?.doc.layers.find(l => l.id === activeShapeTab.selectedLayerId);
  const geom = activeShapeTab?.doc.canvasGeom;
  const canDelete = isShapeStudioOpen
    ? layer ? !layer.locked : activeShapeTab?.doc.kind === 'SHAPE_CANVAS' && geom && geom.nodes.length > (geom.closed ? 3 : 2)
    : edit.child || (!!edit.row && !edit.locked);
  const history = () => isShapeStudioOpen ? useShapeStudioStore.getState() : useStudioStore.getState();
  const pasteTargetTitle = isShapeStudioOpen
    ? (activeShapeTab?.doc.titleFa ?? 'تب فعال')
    : projectTitle;

  return (
    <>
      {!isShapeStudioOpen && <div className="cad-ribbon" role="group" aria-label="فرمان‌های طراحی و ساخت">
        <DrawArch/>
        <DrawerCommand compact/>
        <OffsetCommand/>
        {commands}
      </div>}
      <div
        dir="rtl"
        data-testid="studio-document-tab-bar"
        className={cn(
          'flex min-w-0 items-center justify-between gap-2 overflow-x-auto border-b border-[#141517] bg-[#202125] px-2 pt-1',
          className,
        )}
      >

        {/* Right: Unified Photoshop-Style Document Tab Strip */}
        <div ref={strip} className="flex min-w-32 flex-1 items-end gap-0.5 overflow-x-auto">
          {/* Tab 0: Main Project */}
          <button
            type="button"
            data-testid="studio-doc-tab-main" data-cad-document
            aria-pressed={!isShapeStudioOpen}
            onClick={() => setShapeStudioOpen(false)}
            className={cn(
              'flex h-[26px] shrink-0 items-center gap-1.5 rounded-t-[2px] border-x border-t px-2.5 text-[10px] transition',
              !isShapeStudioOpen
                ? 'border-[#3c3e45] bg-[#28292d] font-bold text-white'
                : 'border-transparent bg-[#1b1c20] text-[#9ca3af] hover:bg-[#25262a] hover:text-[#e8e9ec]',
            )}
          >
            <Layers
              className={cn(
                'h-3 w-3 shrink-0',
                !isShapeStudioOpen ? 'text-[#5ca7f8]' : 'text-[#7d818b]',
              )}
            />
            <span title={projectTitle}>مونتاژ اصلی</span>
            <span className="rounded-[2px] bg-[#36383e] px-1 font-mono text-[9px] text-[#d4d6dc]">
              {draft.rows.length}
            </span>
          </button>

          {/* Shape / Volumetric / Opened Project Tabs */}
          {tabs.map(t => {
            const active = isShapeStudioOpen && t.doc.id === activeTabId;
            return (
              <div
                key={t.doc.id}
                data-cad-document
                aria-pressed={active}
                role="button"
                tabIndex={0}
                onKeyDown={e=>{
                  if(e.target === e.currentTarget && (e.key==='Enter'||e.key===' ')){
                    e.preventDefault();
                    e.currentTarget.click();
                  }
                }}
                data-testid={`shape-tab-${t.doc.id}`}
                onClick={() => {
                  useShapeStudioStore.getState().setActiveTab(t.doc.id);
                  setShapeStudioOpen(true);
                }}
                className={cn(
                  'group flex h-[26px] shrink-0 cursor-pointer items-center gap-1.5 rounded-t-[2px] border-x border-t px-2 text-[10px] transition',
                  active
                    ? 'border-[#3c3e45] bg-[#28292d] font-bold text-white'
                    : 'border-transparent bg-[#1b1c20] text-[#9ca3af] hover:bg-[#25262a] hover:text-[#e8e9ec]',
                )}
              >
                <Shapes
                  className={cn('h-3 w-3 shrink-0', active ? 'text-[#5ca7f8]' : 'text-[#7d818b]')}
                />
                <span className="max-w-[130px] truncate">{t.doc.titleFa}</span>
                {t.doc.layers.length > 0 && (
                  <span className="rounded-[2px] bg-[#114c86] px-1 font-mono text-[9px] text-white">
                    {t.doc.layers.length}
                  </span>
                )}
                {tabs.length > 1 && (
                  <button
                    type="button"
                    aria-label={`بستن تب ${t.doc.titleFa}`}
                    onClick={e => {
                      e.stopPropagation();
                      const wasActive = isShapeStudioOpen && activeTabId === t.doc.id;
                      useShapeStudioStore.getState().closeTab(t.doc.id);
                      if (wasActive && tabs.length <= 1) {
                        setShapeStudioOpen(false);
                      }
                    }}
                    className="rounded-[2px] p-0.5 text-[#7d818b] hover:bg-[#3d4047] hover:text-white"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                )}
              </div>
            );
          })}

          <button
            type="button"
            data-testid="studio-doc-new-tab-btn"
            onClick={() => {
              useShapeStudioStore.getState().addNewTab('SHAPE_CANVAS');
              setShapeStudioOpen(true);
            }}
            className="mb-1 mr-1 inline-flex h-[20px] shrink-0 items-center gap-0.5 rounded-[2px] border border-dashed border-[#4a4d55] px-1.5 text-[9.5px] text-[#b2b5bd] hover:border-[#2f7fe0] hover:text-white"
          >
            <Plus className="h-3 w-3" />
            <span>شکل جدید</span>
          </button>
        </div>

        {/* Left: Cross-Tab Copy / Paste & Open From Other Project */}
        <div className="flex shrink-0 items-center gap-1">
          {!isShapeStudioOpen && !!activeMainRow && <KitchenDesigner compact row={activeMainRow}/>}
          {guide && <button type="button" data-testid="edit-guide" className="rounded border border-sky-700 px-2 py-1 text-xs text-sky-200" onClick={()=>setGuideOpen(true)}>اندازه و نما</button>}
          {!isShapeStudioOpen && !guide && activeMainRow && (
            <button
              type="button"
              data-testid="studio-doc-edit-row-tab-btn"
              onClick={() => {
                useShapeStudioStore.getState().openStudioRowAsTab(activeMainRow);
                setShapeStudioOpen(true);
              }}
              className={`hidden h-[20px] items-center gap-1 rounded-[2px] border px-1.5 text-[9.5px] sm:inline-flex ${CAD_THEME.pillIdle}`}
              title="باز کردن ردیف فعال در تب طراحی شکل"
            >
              <Pencil className="h-2.5 w-2.5" />
              <span>{panelBox(activeMainRow) ? 'ویرایش مرز در تب' : 'ویرایش در تب'}</span>
            </button>
          )}
          <button
            type="button"
            data-testid="studio-doc-open-project-btn"
            aria-label="باز کردن از پروژه دیگر"
            onClick={() => setProjectModalOpen(true)}
            className={`inline-flex h-[20px] items-center gap-1 rounded-[2px] border px-1.5 text-[9.5px] ${CAD_THEME.pillIdle}`}
          >
            <FolderOpen className="h-2.5 w-2.5" />
            <span className="hidden xl:inline">از پروژه دیگر</span>
          </button>
          <div className="mx-0.5 h-3.5 w-px bg-[#3c3e45]" />
          <button type="button" title="واگرد (Ctrl+Z)" aria-label="واگرد"
            disabled={isShapeStudioOpen ? !activeShapeTab?.undoStack.length : !mainUndo}
            className="rounded p-1 hover:bg-white/10 disabled:opacity-35" onClick={() => history().undo()}>
            <Undo2 size={15}/>
          </button>
          <button type="button" title="انجام دوباره (Ctrl+Y)" aria-label="انجام دوباره"
            disabled={isShapeStudioOpen ? !activeShapeTab?.redoStack.length : !mainRedo}
            className="rounded p-1 hover:bg-white/10 disabled:opacity-35" onClick={() => history().redo()}>
            <Redo2 size={15}/>
          </button>
          <button
            type="button"
            data-testid="studio-doc-copy-btn"
            disabled={!isShapeStudioOpen && !activeMainRow}
            onClick={handleCopy}
            className={`inline-flex h-[20px] items-center gap-1 rounded-[2px] border px-1.5 text-[9.5px] ${CAD_THEME.pillIdle}`}
            title="کپی شکل فعال در کلیپ‌بورد بین‌تبی"
          >
            <ClipboardCopy className="h-2.5 w-2.5" />
            <span>کپی</span>
          </button>
          <button
            type="button"
            data-testid="studio-doc-paste-btn"
            disabled={!clipboard && !pasteRow}
            onClick={() => pasteRow ? edit.paste() : setPasteModalOpen(true)}
            className={`inline-flex h-[20px] items-center gap-1 rounded-[2px] border px-1.5 text-[9.5px] disabled:opacity-40 ${CAD_THEME.primaryCta}`}
            title={pasteRow ? "چسباندن قطعه" : clipboard ? `پیست «${clipboard.nameFa}»` : 'کلیپ‌بورد خالی است'}
          >
            <ClipboardPaste className="h-2.5 w-2.5" />
            <span>چسباندن</span>
          </button>
          <button type="button" title="حذف (Delete)" aria-label="حذف انتخاب" disabled={!canDelete}
            className="rounded p-1 text-rose-300 hover:bg-white/10 disabled:opacity-35" onClick={() => {
              if (!isShapeStudioOpen) useStudioStore.getState().deleteSelection(!edit.child);
              else if (layer) useShapeStudioStore.getState().deleteLayer(layer.id);
              else useShapeStudioStore.getState().deleteCanvasNode();
            }}><Trash2 size={15}/></button>
        </div>
      </div>

      {guide && activeMainRow && (guideOpen || pasteModalOpen) ? (
        <DesignEditor key={activeMainRow.studioRowId} initial={guide} row={activeMainRow} clip={pasteModalOpen?clipboard??undefined:undefined}
          close={()=>{setGuideOpen(false);setPasteModalOpen(false)}}/>
      ) : <ShapePasteModal
        key={isShapeStudioOpen ? 'shape' : activeMainRow?.studioRowId ?? 'project'}
        mainTarget={isShapeStudioOpen ? undefined : activeMainRow?.kind === 'FLAT_PANEL'
          ? { label: activeMainRow.label || (activeMainRow.spec as StudioFlatPanelSpec).partName || `ردیف ${draft.rows.indexOf(activeMainRow) + 1}`,
              thickness: (activeMainRow.spec as StudioFlatPanelSpec).thicknessMm ?? draft.projectDefaults?.thicknessMm }
          : null}
        open={pasteModalOpen}
        clipboard={clipboard}
        targetTabTitle={pasteTargetTitle}
        onConfirm={handleConfirmPaste}
        onClose={() => setPasteModalOpen(false)}
      />}

      <OpenProjectTabModal
        open={projectModalOpen}
        onSelectPreset={presetId => {
          useShapeStudioStore.getState().openProjectPresetAsTab(presetId);
          setShapeStudioOpen(true);
          setProjectModalOpen(false);
        }}
        onSelectLocalProject={rec => {
          useShapeStudioStore.getState().openExternalProjectAsTab({
            id: rec.id,
            titleFa: rec.projectTitle || rec.title,
            kind: 'COFFEE_BAR',
          });
          setShapeStudioOpen(true);
          setProjectModalOpen(false);
        }}
        onSelectBuiltInSample={(sampleId, titleFa) => {
          useShapeStudioStore.getState().openExternalProjectAsTab({
            id: sampleId,
            titleFa,
            kind: 'COFFEE_BAR',
          });
          setShapeStudioOpen(true);
          setProjectModalOpen(false);
        }}
        onClose={() => setProjectModalOpen(false)}
      />
    </>
  );
}
