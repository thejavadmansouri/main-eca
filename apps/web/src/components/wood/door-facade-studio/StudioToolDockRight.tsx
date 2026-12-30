'use client';

import * as React from 'react';
import {
  Bookmark,
  Plus,
  Search,
  PanelRight,
  ClipboardPaste,
  DoorClosed,
  FlipHorizontal2,
  Hexagon,
  Layers,
  LayoutGrid,
  Link2,
  MousePointer2,
  Rows3,
  Ruler,
  Shapes,
  Spline,
  Table2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { addBlankAssembly } from './add-blank-assembly';
import { CAD_CSS_VARS, CAD_THEME } from './cad-theme';
import { CadTip } from './StudioTooltip';
import { SmartPasteDialog } from './smart-paste-dialog';
import { StudioTemplatePickerDialog } from './StudioTemplatePickerDialog';
import { applyDrawerStackSplitterMacro, applyMirrorSplitMacro } from './studio-macros';
import {
  createPresetRow,
  STUDIO_PRESETS,
  type StudioPresetCategory,
  type StudioPresetId,
} from './studio-presets';
import {
  resolveAnchorPartRefFromState,
  useStudioStore,
  type StudioActiveTool,
} from './studio-store';
import { stripSceneDisplayState } from './scene-visibility';

export interface StudioToolDockRightProps {
  className?: string;
}

type FlyoutKey = StudioPresetCategory | 'all' | null;

function normalizeQuery(value: string) {
  return value.toLowerCase().replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\s\u200c_-]/g, '');
}

const CATEGORY_TITLES_FA: Record<StudioPresetCategory, string> = {
  curve_arch: 'انواع هلال هود، کافی‌بار و قوس',
  column: 'انواع ستون چندضلعی و مرکب',
  flat_panel: 'انواع درب، جلوکشو و نمای تخت',
  composite_project: 'کافی‌بار، جزیره و پروژه‌های ترکیبی',
  linear_trim: 'تاج، پاخور و زیرچراغی',
  cabinet_units: 'کابینت و یونیت‌های تخصصی',
};

export function StudioToolDockRight({ className }: StudioToolDockRightProps): React.JSX.Element {
  const store = useStudioStore();
  const {
    draft,
    activeRowId,
    activeTool,
    displayUnit,
    isBottomDrawerOpen,
    setActiveTool,
    setStage2DViewMode,
    setBottomDrawerOpen,
    setShapeStudioOpen,
    addRow,
    runBatchCommand,
    applyTemplateSnapshot,
  } = store;

  const [openFlyout, setOpenFlyout] = React.useState<FlyoutKey>(null);
  const [compact, setCompact] = React.useState(false);
  const [query, setQuery] = React.useState('');
  React.useEffect(() => { setQuery(''); }, [openFlyout]);
  const [smartPasteOpen, setSmartPasteOpen] = React.useState(false);
  const [templatesOpen, setTemplatesOpen] = React.useState(false);
  const dockRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (dockRef.current && !dockRef.current.contains(e.target as Node)) {
        setOpenFlyout(null);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, []);

  const handleCreatePreset = (presetId: StudioPresetId, tool: StudioActiveTool) => {
    const thicknessMm = draft.projectDefaults?.thicknessMm ?? 18;
    const newRow = createPresetRow(presetId, {
      rowOrder: draft.rows.length,
      thicknessMm,
    });
    addRow(newRow);
    setActiveTool(tool);
    if (newRow.kind === 'CURVE_ARCH') {
      setStage2DViewMode('seam_plan');
    } else if (newRow.kind === 'COLUMN') {
      setStage2DViewMode('combined_3view');
    } else {
      setStage2DViewMode('blueprint');
    }
    setOpenFlyout(null);
  };

  const flyoutPresets = React.useMemo(
    () => {
      if (!openFlyout) return [];
      const needle = normalizeQuery(query);
      return STUDIO_PRESETS.filter(p => (openFlyout === 'all' || p.category === openFlyout) &&
        normalizeQuery([p.titleFa, p.subtitleFa, p.id, CATEGORY_TITLES_FA[p.category]].join(' ')).includes(needle));
    },
    [openFlyout, query],
  );

  const activeRow = draft.rows.find(r => r.studioRowId === activeRowId) ?? draft.rows[0] ?? null;

  return (
    <aside
      ref={dockRef}
      dir="rtl"
      data-testid="studio-tool-dock-right"
      style={CAD_CSS_VARS}
      aria-label="نوار ابزار طراحی اتوکدی"
      className={cn(
        'relative flex min-h-0 w-11 shrink-0 flex-col border-l border-[#141517] select-none',
        !compact && 'lg:w-36',
        CAD_THEME.sidePanel,
        className,
      )}
    >
      <div className={cn(
        'flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overscroll-contain p-1 [scrollbar-width:thin] [&>span>button]:h-8 [&>span>button]:w-full [&>span>button]:rounded [&_.dock-label]:hidden',
        !compact && 'lg:[&_.dock-label]:inline lg:[&>span>button]:justify-start lg:[&>span>button]:gap-2 lg:[&>span>button]:px-2 lg:[&>span>button]:font-sans lg:[&>span>button]:text-[11px]',
      )}>
      <button type="button" aria-label="نمایش نام ابزارها" aria-pressed={!compact}
        className="hidden h-7 shrink-0 items-center justify-between rounded px-2 text-[11px] text-slate-300 hover:bg-white/10 lg:flex"
        onClick={() => setCompact(v => !v)}>
        {!compact && <span>ابزار طراحی</span>}<PanelRight size={15} />
      </button>
      <CadTip label="افزودن مونتاژ خالی" side="left">
        <button type="button" data-testid="dock-blank-assembly" aria-label="مونتاژ خالی"
          onClick={() => { setOpenFlyout(null); addBlankAssembly(); }}
          className={cn('flex items-center justify-center border font-medium', CAD_THEME.primaryCta)}>
          <Plus size={16} /><span className="dock-label">مونتاژ خالی</span>
        </button>
      </CadTip>
      <CadTip label="جستجوی همه مدل‌ها" side="left">
        <button type="button" aria-expanded={openFlyout === 'all'} aria-label="جستجوی همه مدل‌ها"
          onClick={() => setOpenFlyout(prev => prev === 'all' ? null : 'all')}
          className={cn('flex items-center justify-center border', openFlyout === 'all' ? CAD_THEME.toolBtnActive : CAD_THEME.pillIdle)}>
          <Search size={15} /><span className="dock-label">جستجوی مدل</span>
        </button>
      </CadTip>
      {/* 1. Select / Direct Edit */}
      <CadTip label="انتخاب و ویرایش مستقیم" shortcut="V" side="left">
        <button
          type="button"
          data-testid="tool-dock-select-btn"
          aria-label="ابزار انتخاب"
          aria-pressed={activeTool === 'select'}
          onClick={() => {
            setActiveTool('select');
            setOpenFlyout(null);
          }}
          className={cn(
            'flex h-7 w-7 items-center justify-center rounded-[2px] border transition-colors',
            activeTool === 'select' ? CAD_THEME.toolBtnActive : CAD_THEME.toolBtnIdle,
          )}
        >
          <MousePointer2 className="h-3.5 w-3.5" />
          <span className="dock-label">انتخاب</span>
        </button>
      </CadTip>

      <div className="my-1 h-px shrink-0 bg-[#454952]" />

      {/* 2. Curve & Hood Arch Presets */}
      <CadTip label="هلال هود، کافی‌بار و انواع قوس" shortcut="Alt+3" side="left">
        <button
          type="button"
          data-testid="tool-dock-curve-btn"
          aria-label="ابزار هلال و قوس"
          aria-expanded={openFlyout === 'curve_arch'}
          onClick={() => {
            setActiveTool('curve_arch');
            setOpenFlyout(prev => (prev === 'curve_arch' ? null : 'curve_arch'));
          }}
          className={cn(
            'relative flex h-7 w-7 items-center justify-center rounded-[2px] border transition-colors',
            openFlyout === 'curve_arch' || activeTool === 'curve_arch'
              ? CAD_THEME.toolBtnActive
              : CAD_THEME.toolBtnIdle,
          )}
        >
          <Spline className="h-3.5 w-3.5" />
          <span className="absolute bottom-0.5 left-0.5 h-0 w-0 border-b-[4px] border-r-[4px] border-b-[#8a8e99] border-r-transparent" />
          <span className="dock-label">هلال و قوس</span>
        </button>
      </CadTip>

      {/* 2b. Multi-Tab Shape & Volumetric Studio (60 Shapes) */}
      <CadTip label="استودیو شکل، قوس و ترکیب حجمی (۶۰ شکل)" side="left">
        <button
          type="button"
          data-testid="tool-dock-shape-studio-btn"
          aria-label="استودیو شکل و ترکیب حجمی"
          onClick={() => {
            setShapeStudioOpen(true);
            setOpenFlyout(null);
          }}
          className={cn(
            'flex h-7 w-7 items-center justify-center rounded-[2px] border transition-colors',
            CAD_THEME.toolBtnIdle,
          )}
        >
          <Shapes className="h-3.5 w-3.5 text-[#5ca7f8]" />
          <span className="dock-label">طراحی شکل</span>
        </button>
      </CadTip>

      {/* 3. Column Presets */}
      <CadTip label="ستون چندضلعی، پخ‌دار و مرکب" shortcut="Alt+2" side="left">
        <button
          type="button"
          data-testid="tool-dock-column-btn"
          aria-label="ابزار ستون"
          aria-expanded={openFlyout === 'column'}
          onClick={() => {
            setActiveTool('column');
            setOpenFlyout(prev => (prev === 'column' ? null : 'column'));
          }}
          className={cn(
            'relative flex h-7 w-7 items-center justify-center rounded-[2px] border transition-colors',
            openFlyout === 'column' || activeTool === 'column'
              ? CAD_THEME.toolBtnActive
              : CAD_THEME.toolBtnIdle,
          )}
        >
          <Hexagon className="h-3.5 w-3.5" />
          <span className="absolute bottom-0.5 left-0.5 h-0 w-0 border-b-[4px] border-r-[4px] border-b-[#8a8e99] border-r-transparent" />
          <span className="dock-label">ستون</span>
        </button>
      </CadTip>

      {/* 4. Door / Drawer / Facade Presets */}
      <CadTip label="درب، جلوکشو و نمای تخت" shortcut="Alt+1" side="left">
        <button
          type="button"
          data-testid="tool-dock-door-btn"
          aria-label="ابزار درب و نما"
          aria-expanded={openFlyout === 'flat_panel'}
          onClick={() => {
            setActiveTool('door');
            setOpenFlyout(prev => (prev === 'flat_panel' ? null : 'flat_panel'));
          }}
          className={cn(
            'relative flex h-7 w-7 items-center justify-center rounded-[2px] border transition-colors',
            openFlyout === 'flat_panel' || activeTool === 'door'
              ? CAD_THEME.toolBtnActive
              : CAD_THEME.toolBtnIdle,
          )}
        >
          <DoorClosed className="h-3.5 w-3.5" />
          <span className="absolute bottom-0.5 left-0.5 h-0 w-0 border-b-[4px] border-r-[4px] border-b-[#8a8e99] border-r-transparent" />
          <span className="dock-label">درب و نما</span>
        </button>
      </CadTip>

      {/* 4b. Composite Project (Coffee Bar & Islands) Presets */}
      <CadTip label="کافی‌بار، جزیره و پروژه‌های ترکیبی" side="left">
        <button
          type="button"
          data-testid="tool-dock-composite-btn"
          aria-label="پروژه‌های ترکیبی"
          aria-expanded={openFlyout === 'composite_project'}
          onClick={() => {
            setActiveTool('select');
            setOpenFlyout(prev => (prev === 'composite_project' ? null : 'composite_project'));
          }}
          className={cn(
            'relative flex h-7 w-7 items-center justify-center rounded-[2px] border transition-colors',
            openFlyout === 'composite_project'
              ? CAD_THEME.toolBtnActive
              : CAD_THEME.toolBtnIdle,
          )}
        >
          <Layers className="h-3.5 w-3.5" />
          <span className="absolute bottom-0.5 left-0.5 h-0 w-0 border-b-[4px] border-r-[4px] border-b-[#8a8e99] border-r-transparent" />
          <span className="dock-label">کافی‌بار و جزیره</span>
        </button>
      </CadTip>

      {/* 4b2. Specialized Cabinet Units */}
      <CadTip label="کابینت و یونیت‌های تخصصی" side="left">
        <button
          type="button"
          data-testid="tool-dock-cabinet-units-btn"
          aria-label="کابینت و یونیت‌های تخصصی"
          aria-expanded={openFlyout === 'cabinet_units'}
          onClick={() => {
            setActiveTool('select');
            setOpenFlyout(prev => (prev === 'cabinet_units' ? null : 'cabinet_units'));
          }}
          className={cn(
            'relative flex h-7 w-7 items-center justify-center rounded-[2px] border transition-colors',
            openFlyout === 'cabinet_units'
              ? CAD_THEME.toolBtnActive
              : CAD_THEME.toolBtnIdle,
          )}
        >
          <Table2 className="h-3.5 w-3.5" />
          <span className="absolute bottom-0.5 left-0.5 h-0 w-0 border-b-[4px] border-r-[4px] border-b-[#8a8e99] border-r-transparent" />
          <span className="dock-label">کابینت</span>
        </button>
      </CadTip>

      {/* 4c. Linear Trim (Crown, Plinth, Under-Light) Presets */}
      <CadTip label="تاج، پاخور و زیرچراغی" side="left">
        <button
          type="button"
          data-testid="tool-dock-linear-trim-btn"
          aria-label="تاج و پاخور و زیرچراغی"
          aria-expanded={openFlyout === 'linear_trim'}
          onClick={() => {
            setActiveTool('linear_trim');
            setOpenFlyout(prev => (prev === 'linear_trim' ? null : 'linear_trim'));
          }}
          className={cn(
            'relative flex h-7 w-7 items-center justify-center rounded-[2px] border transition-colors',
            openFlyout === 'linear_trim' || activeTool === 'linear_trim'
              ? CAD_THEME.toolBtnActive
              : CAD_THEME.toolBtnIdle,
          )}
        >
          <Ruler className="h-3.5 w-3.5" />
          <span className="absolute bottom-0.5 left-0.5 h-0 w-0 border-b-[4px] border-r-[4px] border-b-[#8a8e99] border-r-transparent" />
          <span className="dock-label">تاج و پاخور</span>
        </button>
      </CadTip>

      <div className="my-1 h-px shrink-0 bg-[#454952]" />

      {/* 5. FaceCanvas / CNC Frame Mode */}
      <CadTip label="ویرایش قاب و ابزار داخلی (FaceCanvas)" side="left">
        <button
          type="button"
          data-testid="tool-dock-canvas-btn"
          aria-label="قاب و بوم داخلی"
          onClick={() => {
            setActiveTool('face_canvas');
            setStage2DViewMode('blueprint');
            setOpenFlyout(null);
          }}
          className={cn(
            'flex h-7 w-7 items-center justify-center rounded-[2px] border transition-colors',
            activeTool === 'face_canvas' ? CAD_THEME.toolBtnActive : CAD_THEME.toolBtnIdle,
          )}
        >
          <LayoutGrid className="h-3.5 w-3.5" />
          <span className="dock-label">قاب و بوم</span>
        </button>
      </CadTip>

      {/* 5b. Positive / Negative Volume Stack */}
      <CadTip label="حجم مثبت (+) و منفی (−)" side="left">
        <button
          type="button"
          data-testid="tool-dock-volume-btn"
          aria-label="حجم مثبت و منفی"
          onClick={() => {
            if (activeRow) {
              store.focusPartForEditing({
                rowId: activeRow.studioRowId,
                faceId: store.activeFaceId,
                tab: 'volumes',
              });
            } else {
              store.setActiveInspectorTab('volumes');
            }
            setOpenFlyout(null);
          }}
          className={cn(
            'flex h-7 w-7 items-center justify-center rounded-[2px] border font-mono text-xs font-bold transition-colors',
            store.activeInspectorTab === 'volumes'
              ? CAD_THEME.toolBtnActive
              : CAD_THEME.toolBtnIdle,
          )}
        >
          ±
          <span className="dock-label">حجم مثبت و منفی</span>
        </button>
      </CadTip>

      {/* 5c. Pair Connect Two Parts (Ctrl + Click) */}
      <CadTip label="اتصال قطعات به هم" shortcut="Ctrl+Click" side="left">
        <button
          type="button"
          data-testid="tool-dock-pair-btn"
          aria-label="اتصال دو قطعه"
          aria-pressed={activeTool === 'pair_connect'}
          onClick={() => {
            if (activeTool === 'pair_connect') {
              setActiveTool('select');
            } else {
              const anchor = resolveAnchorPartRefFromState(store);
              if (anchor) {
                store.startPairConnectFromPart(anchor);
              } else {
                setActiveTool('pair_connect');
              }
            }
            setOpenFlyout(null);
          }}
          className={cn(
            'flex h-7 w-7 items-center justify-center rounded-[2px] border transition-colors',
            activeTool === 'pair_connect' ? CAD_THEME.toolBtnActive : CAD_THEME.toolBtnIdle,
          )}
        >
          <Link2 className="h-3.5 w-3.5" />
          <span className="dock-label">اتصال</span>
        </button>
      </CadTip>

      {/* 6. Mirror / Double Door Macro */}
      <CadTip label="جفت‌لنگه قرینه با درز ۳mm" shortcut="Alt+M" side="left">
        <button
          type="button"
          data-testid="tool-dock-mirror-btn"
          aria-label="جفت‌لنگه قرینه"
          onClick={() => {
            applyMirrorSplitMacro(store);
            setOpenFlyout(null);
          }}
          className={cn(
            'flex h-7 w-7 items-center justify-center rounded-[2px] border transition-colors',
            CAD_THEME.toolBtnIdle,
          )}
        >
          <FlipHorizontal2 className="h-3.5 w-3.5" />
          <span className="dock-label">قرینه</span>
        </button>
      </CadTip>

      {/* 6b. 3-Drawer Stack Macro */}
      <CadTip label="تقسیم پنل به ۳ پیشانی کشو" side="left">
        <button
          type="button"
          data-testid="tool-dock-drawers-btn"
          aria-label="تقسیم ۳ پیشانی کشو"
          onClick={() => {
            applyDrawerStackSplitterMacro(store, 3);
            setOpenFlyout(null);
          }}
          className={cn(
            'flex h-7 w-7 items-center justify-center rounded-[2px] border transition-colors',
            CAD_THEME.toolBtnIdle,
          )}
        >
          <Rows3 className="h-3.5 w-3.5" />
          <span className="dock-label">تقسیم کشو</span>
        </button>
      </CadTip>

      {/* 7. Smart Paste / Excel */}
      <CadTip label="ورود دسته‌ای از اکسل" shortcut="Alt+4" side="left">
        <button
          type="button"
          data-testid="tool-dock-smartpaste-btn"
          aria-label="ورود از اکسل"
          onClick={() => {
            setSmartPasteOpen(true);
            setOpenFlyout(null);
          }}
          className={cn(
            'flex h-7 w-7 items-center justify-center rounded-[2px] border transition-colors',
            CAD_THEME.toolBtnIdle,
          )}
        >
          <ClipboardPaste className="h-3.5 w-3.5" />
          <span className="dock-label">ورود اکسل</span>
        </button>
      </CadTip>

      {/* 8. 3-Level Workshop Templates */}
      <CadTip label="الگوهای ذخیره‌شده (کارخانه / کارگاه / شخصی)" side="left">
        <button
          type="button"
          data-testid="tool-dock-templates-btn"
          aria-label="کتابخانه الگوها"
          onClick={() => {
            setTemplatesOpen(true);
            setOpenFlyout(null);
          }}
          className={cn(
            'flex h-7 w-7 items-center justify-center rounded-[2px] border transition-colors',
            CAD_THEME.toolBtnIdle,
          )}
        >
          <Bookmark className="h-3.5 w-3.5" />
          <span className="dock-label">الگوهای من</span>
        </button>
      </CadTip>

      <div className="mt-auto h-px shrink-0 bg-[#454952]" />

      {/* 9. Toggle Bottom Parts Table Drawer */}
      <CadTip label={isBottomDrawerOpen ? 'بستن جدول قطعات' : 'باز کردن جدول قطعات'} side="left">
        <button
          type="button"
          data-testid="tool-dock-table-btn"
          aria-label="تغییر نمایش جدول قطعات"
          aria-pressed={isBottomDrawerOpen}
          onClick={() => setBottomDrawerOpen(!isBottomDrawerOpen)}
          className={cn(
            'flex h-7 w-7 items-center justify-center rounded-[2px] border transition-colors',
            isBottomDrawerOpen ? CAD_THEME.toolBtnActive : CAD_THEME.toolBtnIdle,
          )}
        >
          <Table2 className="h-3.5 w-3.5" />
          <span className="dock-label">جدول قطعات</span>
        </button>
      </CadTip>

      </div>
      {/* Flyout Menu (opens cleanly to the left of the Right Tool Dock in RTL) */}
      {openFlyout && (
        <div
          data-testid={`tool-dock-flyout-${openFlyout}`}
          onKeyDown={event => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              dockRef.current?.querySelector<HTMLButtonElement>('button[aria-expanded="true"]')?.focus();
              setOpenFlyout(null);
            }
          }}
          className="absolute top-1 right-full z-50 mr-1 flex max-h-[calc(100%-8px)] w-72 max-w-[calc(100vw-68px)] flex-col rounded-lg border border-[#4a4d55] bg-[#25262a] p-2 shadow-2xl"
        >
          <div className="mb-1 flex items-center justify-between border-b border-[#3c3e45] pb-1 text-[9.5px] font-bold text-[#e8e9ec]">
            <span>{openFlyout === 'all' ? 'همه مدل‌ها' : CATEGORY_TITLES_FA[openFlyout]} ({flyoutPresets.length})</span>
            <button
              type="button"
              onClick={() => setOpenFlyout(null)}
              className="rounded-[2px] px-1.5 py-0.5 text-[9px] text-[#8a8e99] hover:bg-[#36383e] hover:text-white"
            >
              بستن
            </button>
          </div>
          <input key={openFlyout} autoFocus type="search" value={query} aria-label="جستجوی مدل"
            placeholder="نام مدل یا کد آن را بنویسید" onChange={event => setQuery(event.target.value)}
            className="mb-2 h-9 shrink-0 rounded border border-slate-600 bg-[#17191e] px-2 text-xs text-white focus:border-sky-400" />
          <div className="min-h-0 space-y-1 overflow-y-auto overscroll-contain">
            {!flyoutPresets.length && <p role="status" className="p-3 text-xs text-slate-300">مدلی پیدا نشد.</p>}
            {flyoutPresets.map(preset => (
              <button
                key={preset.id}
                type="button"
                data-testid={`tool-preset-${preset.id}`}
                onClick={() =>
                  handleCreatePreset(
                    preset.id,
                    preset.category === 'curve_arch'
                      ? 'curve_arch'
                      : preset.category === 'column'
                        ? 'column'
                        : preset.category === 'linear_trim'
                          ? 'linear_trim'
                          : 'door',
                  )
                }
                className="flex w-full flex-col items-start rounded-[2px] border border-transparent bg-[#1d1e21] px-2 py-1 text-right transition hover:border-[#2f7fe0] hover:bg-[#114c86]"
              >
                <span className="text-[11px] font-semibold text-[#e8e9ec]">
                  {preset.titleFa}
                </span>
                <span className="text-[9.5px] text-[#b2b5bd]">{preset.subtitleFa}</span>
                <span className="mt-0.5 font-mono text-[9.5px] text-[#5ca7f8]">
                  {preset.dimensionsHintFa}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {smartPasteOpen && (
        <SmartPasteDialog
          open={smartPasteOpen}
          displayUnit={displayUnit}
          defaultThicknessMm={draft.projectDefaults?.thicknessMm}
          onClose={() => setSmartPasteOpen(false)}
          onInsertRows={rows => {
            runBatchCommand(`درج گروهی ${rows.length} ردیف`, nextDraft => ({
              ...nextDraft,
              rows: [...nextDraft.rows, ...rows],
            }));
          }}
        />
      )}

      {templatesOpen && (
        <StudioTemplatePickerDialog
          open={templatesOpen}
          onOpenChange={setTemplatesOpen}
          category="ALL"
          allowCategorySwitch
          currentPayload={
            activeRow
              ? activeRow.kind === 'FLAT_PANEL'
                ? {
                    kind: activeRow.kind,
                    label: activeRow.label,
                    quantity: activeRow.quantity,
                    spec: activeRow.spec,
                    ...(activeRow.options ? { options: activeRow.options } : {}),
                  }
                : { studioRow: stripSceneDisplayState(activeRow) }
              : null
          }
          onApply={(snapshot, record) => {
            const p = snapshot.payloadSnapshot as Record<string, unknown>;
            const rowId = `tpl-${record.code.toLowerCase()}-${Date.now().toString(36)}`;
            if (p.studioRow && typeof p.studioRow === 'object') {
              addRow({
                ...(p.studioRow as typeof draft.rows[number]),
                studioRowId: rowId,
                rowOrder: draft.rows.length,
              });
            } else if (typeof p.kind === 'string' && p.spec && typeof p.spec === 'object') {
              const rawRow = p as unknown as typeof draft.rows[number];
              addRow({
                ...rawRow,
                studioRowId: rowId,
                rowOrder: draft.rows.length,
                label: rawRow.label ?? record.nameFa,
                quantity: typeof rawRow.quantity === 'number' ? rawRow.quantity : 1,
              });
            } else if (record.category === 'PARAMETRIC_ASSEMBLY') {
              addRow({
                studioRowId: rowId,
                rowOrder: draft.rows.length,
                label: record.nameFa,
                quantity: 1,
                kind: 'PARAMETRIC_ASSEMBLY',
                spec: p,
              });
            } else if (record.category === 'COMPOSITE_PROJECT') {
              addRow({
                studioRowId: rowId,
                rowOrder: draft.rows.length,
                label: record.nameFa,
                quantity: 1,
                kind: 'COMPOSITE_PROJECT',
                spec: p,
              });
            } else if (record.category === 'CURVE_PRESET' && (!activeRow || activeRow.kind !== 'CURVE_ARCH')) {
              addRow({
                studioRowId: rowId,
                rowOrder: draft.rows.length,
                label: record.nameFa,
                quantity: 1,
                kind: 'CURVE_ARCH',
                spec: {
                  curveArchSpec: p.curveArchSpec ?? p,
                },
              });
            } else if (record.category === 'COLUMN_PRESET' && (!activeRow || activeRow.kind !== 'COLUMN')) {
              addRow({
                studioRowId: rowId,
                rowOrder: draft.rows.length,
                label: record.nameFa,
                quantity: 1,
                kind: 'COLUMN',
                spec: {
                  columnSpec: p.columnSpec ?? p,
                },
              });
            } else if (activeRow) {
              applyTemplateSnapshot({ rowId: activeRow.studioRowId }, snapshot);
            }
            setTemplatesOpen(false);
          }}
        />
      )}
    </aside>
  );
}
