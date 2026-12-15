'use client';

import * as React from 'react';
import {
  Bookmark,
  ClipboardPaste,
  DoorClosed,
  FlipHorizontal2,
  Hexagon,
  Layers,
  LayoutGrid,
  MousePointer2,
  Spline,
  Table2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { CAD_THEME } from './cad-theme';
import { SmartPasteDialog } from './smart-paste-dialog';
import { StudioTemplatePickerDialog } from './StudioTemplatePickerDialog';
import { applyMirrorSplitMacro } from './studio-macros';
import {
  createPresetRow,
  STUDIO_PRESETS,
  type StudioPresetCategory,
  type StudioPresetId,
} from './studio-presets';
import { useStudioStore, type StudioActiveTool } from './studio-store';

export interface StudioToolDockRightProps {
  className?: string;
}

type FlyoutKey = StudioPresetCategory | null;

const CATEGORY_TITLES_FA: Record<StudioPresetCategory, string> = {
  curve_arch: 'انواع هلال هود، کافی‌بار و قوس',
  column: 'انواع ستون چندضلعی و مرکب',
  flat_panel: 'انواع درب، جلوکشو و نمای تخت',
  composite_project: 'پروژه‌های ترکیبی (کافی‌بار)',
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
    addRow,
    runBatchCommand,
    applyTemplateSnapshot,
  } = store;

  const [openFlyout, setOpenFlyout] = React.useState<FlyoutKey>(null);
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
    () => (openFlyout ? STUDIO_PRESETS.filter(p => p.category === openFlyout) : []),
    [openFlyout],
  );

  const activeRow = draft.rows.find(r => r.studioRowId === activeRowId) ?? draft.rows[0] ?? null;

  return (
    <aside
      ref={dockRef}
      dir="rtl"
      data-testid="studio-tool-dock-right"
      aria-label="نوار ابزار طراحی اتوکدی"
      className={cn(
        'relative flex w-12 shrink-0 flex-col items-center gap-1 border-l py-2 select-none',
        CAD_THEME.panelBg,
        className,
      )}
    >
      {/* 1. Select / Direct Edit */}
      <button
        type="button"
        data-testid="tool-dock-select-btn"
        title="انتخاب و ویرایش مستقیم (V)"
        aria-label="ابزار انتخاب"
        aria-pressed={activeTool === 'select'}
        onClick={() => {
          setActiveTool('select');
          setOpenFlyout(null);
        }}
        className={cn(
          'flex h-8 w-8 items-center justify-center rounded border transition-colors',
          activeTool === 'select' ? CAD_THEME.toolBtnActive : CAD_THEME.toolBtnIdle,
        )}
      >
        <MousePointer2 className="h-4 w-4" />
      </button>

      <div className="my-0.5 h-px w-7 bg-[#3a3d45]" />

      {/* 2. Curve & Hood Arch Presets */}
      <button
        type="button"
        data-testid="tool-dock-curve-btn"
        title="هلال هود، کافی‌بار و انواع قوس (Alt+3)"
        aria-label="ابزار هلال و قوس"
        aria-expanded={openFlyout === 'curve_arch'}
        onClick={() => {
          setActiveTool('curve_arch');
          setOpenFlyout(prev => (prev === 'curve_arch' ? null : 'curve_arch'));
        }}
        className={cn(
          'relative flex h-8 w-8 items-center justify-center rounded border transition-colors',
          openFlyout === 'curve_arch' || activeTool === 'curve_arch'
            ? CAD_THEME.toolBtnActive
            : CAD_THEME.toolBtnIdle,
        )}
      >
        <Spline className="h-4 w-4 text-[#7dd3fc]" />
        <span className="absolute bottom-0.5 left-0.5 h-1 w-1 rounded-full bg-[#38bdf8]" />
      </button>

      {/* 3. Column Presets */}
      <button
        type="button"
        data-testid="tool-dock-column-btn"
        title="ستون چندضلعی، پخ‌دار و مرکب (Alt+2)"
        aria-label="ابزار ستون"
        aria-expanded={openFlyout === 'column'}
        onClick={() => {
          setActiveTool('column');
          setOpenFlyout(prev => (prev === 'column' ? null : 'column'));
        }}
        className={cn(
          'relative flex h-8 w-8 items-center justify-center rounded border transition-colors',
          openFlyout === 'column' || activeTool === 'column'
            ? CAD_THEME.toolBtnActive
            : CAD_THEME.toolBtnIdle,
        )}
      >
        <Hexagon className="h-4 w-4 text-violet-300" />
        <span className="absolute bottom-0.5 left-0.5 h-1 w-1 rounded-full bg-violet-400" />
      </button>

      {/* 4. Door / Drawer / Facade Presets */}
      <button
        type="button"
        data-testid="tool-dock-door-btn"
        title="درب، جلوکشو و نمای تخت (Alt+1)"
        aria-label="ابزار درب و نما"
        aria-expanded={openFlyout === 'flat_panel'}
        onClick={() => {
          setActiveTool('door');
          setOpenFlyout(prev => (prev === 'flat_panel' ? null : 'flat_panel'));
        }}
        className={cn(
          'relative flex h-8 w-8 items-center justify-center rounded border transition-colors',
          openFlyout === 'flat_panel' || activeTool === 'door'
            ? CAD_THEME.toolBtnActive
            : CAD_THEME.toolBtnIdle,
        )}
      >
        <DoorClosed className="h-4 w-4 text-amber-300" />
        <span className="absolute bottom-0.5 left-0.5 h-1 w-1 rounded-full bg-amber-400" />
      </button>

      {/* 4b. Composite Project (Coffee Bar) Presets */}
      <button
        type="button"
        data-testid="tool-dock-composite-btn"
        title="پروژه‌های ترکیبی (کافی‌بار)"
        aria-label="پروژه‌های ترکیبی"
        aria-expanded={openFlyout === 'composite_project'}
        onClick={() => {
          setActiveTool('select');
          setOpenFlyout(prev => (prev === 'composite_project' ? null : 'composite_project'));
        }}
        className={cn(
          'relative flex h-8 w-8 items-center justify-center rounded border transition-colors',
          openFlyout === 'composite_project'
            ? CAD_THEME.toolBtnActive
            : CAD_THEME.toolBtnIdle,
        )}
      >
        <Layers className="h-4 w-4 text-emerald-300" />
        <span className="absolute bottom-0.5 left-0.5 h-1 w-1 rounded-full bg-emerald-400" />
      </button>

      <div className="my-0.5 h-px w-7 bg-[#3a3d45]" />

      {/* 5. FaceCanvas / CNC Frame Mode */}
      <button
        type="button"
        data-testid="tool-dock-canvas-btn"
        title="ویرایش قاب و ابزار داخلی (FaceCanvas)"
        aria-label="قاب و بوم داخلی"
        onClick={() => {
          setActiveTool('face_canvas');
          setStage2DViewMode('blueprint');
          setOpenFlyout(null);
        }}
        className={cn(
          'flex h-8 w-8 items-center justify-center rounded border transition-colors',
          activeTool === 'face_canvas' ? CAD_THEME.toolBtnActive : CAD_THEME.toolBtnIdle,
        )}
      >
        <LayoutGrid className="h-4 w-4" />
      </button>

      {/* 6. Mirror / Double Door Macro */}
      <button
        type="button"
        data-testid="tool-dock-mirror-btn"
        title="جفت‌لنگه قرینه با درز ۳mm (Alt+M)"
        aria-label="جفت‌لنگه قرینه"
        onClick={() => {
          applyMirrorSplitMacro(store);
          setOpenFlyout(null);
        }}
        className={cn(
          'flex h-8 w-8 items-center justify-center rounded border transition-colors',
          CAD_THEME.toolBtnIdle,
        )}
      >
        <FlipHorizontal2 className="h-4 w-4" />
      </button>

      {/* 7. Smart Paste / Excel */}
      <button
        type="button"
        data-testid="tool-dock-smartpaste-btn"
        title="ورود دسته‌ای از اکسل (Alt+4)"
        aria-label="ورود از اکسل"
        onClick={() => {
          setSmartPasteOpen(true);
          setOpenFlyout(null);
        }}
        className={cn(
          'flex h-8 w-8 items-center justify-center rounded border transition-colors',
          CAD_THEME.toolBtnIdle,
        )}
      >
        <ClipboardPaste className="h-4 w-4 text-emerald-300" />
      </button>

      {/* 8. 3-Level Workshop Templates */}
      <button
        type="button"
        data-testid="tool-dock-templates-btn"
        title="الگوهای ذخیره شده (کارخانه / کارگاه / شخصی)"
        aria-label="کتابخانه الگوها"
        onClick={() => {
          setTemplatesOpen(true);
          setOpenFlyout(null);
        }}
        className={cn(
          'flex h-8 w-8 items-center justify-center rounded border transition-colors',
          CAD_THEME.toolBtnIdle,
        )}
      >
        <Bookmark className="h-4 w-4 text-amber-300" />
      </button>

      <div className="mt-auto h-px w-7 bg-[#3a3d45]" />

      {/* 9. Toggle Bottom Parts Table Drawer */}
      <button
        type="button"
        data-testid="tool-dock-table-btn"
        title={isBottomDrawerOpen ? 'بستن جدول قطعات' : 'باز کردن جدول قطعات'}
        aria-label="تغییر نمایش جدول قطعات"
        aria-pressed={isBottomDrawerOpen}
        onClick={() => setBottomDrawerOpen(!isBottomDrawerOpen)}
        className={cn(
          'flex h-8 w-8 items-center justify-center rounded border transition-colors',
          isBottomDrawerOpen ? CAD_THEME.toolBtnActive : CAD_THEME.toolBtnIdle,
        )}
      >
        <Table2 className="h-4 w-4" />
      </button>

      {/* Flyout Menu (opens cleanly to the left of the Right Tool Dock in RTL) */}
      {openFlyout && (
        <div
          data-testid={`tool-dock-flyout-${openFlyout}`}
          className="absolute top-10 right-full z-40 mr-1.5 w-72 rounded-lg border border-[#454a54] bg-[#24262b] p-2 shadow-2xl"
        >
          <div className="mb-1.5 flex items-center justify-between border-b border-[#3a3d45] pb-1.5 text-[11px] font-semibold text-[#f3f4f6]">
            <span>{CATEGORY_TITLES_FA[openFlyout]}</span>
            <button
              type="button"
              onClick={() => setOpenFlyout(null)}
              className="rounded px-1.5 py-0.5 text-[10px] text-[#9ca3af] hover:bg-[#343841] hover:text-white"
            >
              بستن
            </button>
          </div>
          <div className="max-h-80 space-y-1 overflow-y-auto">
            {flyoutPresets.map(preset => (
              <button
                key={preset.id}
                type="button"
                data-testid={`tool-preset-${preset.id}`}
                onClick={() =>
                  handleCreatePreset(
                    preset.id,
                    openFlyout === 'curve_arch'
                      ? 'curve_arch'
                      : openFlyout === 'column'
                        ? 'column'
                        : 'door',
                  )
                }
                className="flex w-full flex-col items-start rounded border border-[#3a3d45] bg-[#1e2025] px-2.5 py-1.5 text-right transition hover:border-[#38bdf8] hover:bg-[#2c303a]"
              >
                <span className="text-[11.5px] font-semibold text-[#f3f4f6]">
                  {preset.titleFa}
                </span>
                <span className="text-[10px] text-[#c4c9d4]">{preset.subtitleFa}</span>
                <span className="mt-0.5 font-mono text-[10px] text-[#7dd3fc]">
                  {preset.dimensionsHintFa}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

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

      <StudioTemplatePickerDialog
        open={templatesOpen}
        onOpenChange={setTemplatesOpen}
        category={
          activeRow?.kind === 'CURVE_ARCH'
            ? 'CURVE_PRESET'
            : activeRow?.kind === 'COLUMN'
              ? 'COLUMN_PRESET'
              : 'FACE_CANVAS'
        }
        allowCategorySwitch
        onApply={snapshot => {
          if (activeRow) {
            applyTemplateSnapshot({ rowId: activeRow.studioRowId }, snapshot);
          }
          setTemplatesOpen(false);
        }}
      />
    </aside>
  );
}
