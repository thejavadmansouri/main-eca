'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Box,
  Columns2,
  Folder,
  Grid,
  Magnet,
  Maximize2,
  Minimize2,
  PanelBottom,
  PanelLeft,
  Ruler,
  Sliders,
  User,
} from 'lucide-react';
import { CAD_CSS_VARS, CAD_THEME } from './cad-theme';
import { ProjectDefaultsBar, type AutosaveStatus } from './ProjectDefaultsBar';
import { StudioBottomBar } from './StudioBottomBar';
import { StudioCommandGrid } from './StudioCommandGrid';
import {
  isNativeEditableTarget,
  StudioContextMenu,
  type StudioContextMenuTarget,
} from './StudioContextMenu';
import { StudioToolDockRight } from './StudioToolDockRight';
import { useStudioStore, type StudioLayoutMode } from './studio-store';

export interface DoorFacadeStudioProps {
  orderId?: string;
  projectTitle?: string;
  customerName?: string;
  className?: string;
  onEnterNesting?: () => void;
  autosaveStatus?: AutosaveStatus;
  stage2DSlot?: React.ReactNode;
  inspectorSlot?: React.ReactNode;
  viewer3DSlot?: React.ReactNode;
  has3DViewer?: boolean;
}

const INSPECTOR_DEFAULT_WIDTH_PX = 340;
const INSPECTOR_MIN_WIDTH_PX = 260;
const INSPECTOR_MAX_WIDTH_PX = 680;
const INSPECTOR_WIDTH_STORAGE_KEY = 'kardo-studio-inspector-width-px';

const LAYOUT_RATIOS: Record<
  StudioLayoutMode,
  { gridPct: number; visualPct: number; labelFa: string; drawerHeightClass: string }
> = {
  fast_80_20: {
    gridPct: 80,
    visualPct: 20,
    labelFa: 'ورود سریع',
    drawerHeightClass: 'h-[52%] min-h-[260px]',
  },
  standard_60_40: {
    gridPct: 60,
    visualPct: 40,
    labelFa: 'متعادل CAD',
    drawerHeightClass: 'h-[38%] min-h-[235px]',
  },
  pro_30_70: {
    gridPct: 30,
    visualPct: 70,
    labelFa: 'بوم بزرگ',
    drawerHeightClass: 'h-[26%] min-h-[175px]',
  },
};

export function DoorFacadeStudio({
  orderId,
  projectTitle,
  customerName,
  className = '',
  onEnterNesting,
  autosaveStatus = 'idle',
  stage2DSlot,
  inspectorSlot,
  viewer3DSlot,
  has3DViewer = false,
}: DoorFacadeStudioProps) {
  const {
    draft,
    activeRowId,
    activeFaceId,
    layoutMode,
    isFullscreen,
    activeViewport,
    isBottomDrawerOpen,
    isInspectorOpen,
    showGrid,
    snapToMm,
    setLayoutMode,
    toggleFullscreen,
    setOrderId,
    setActiveViewport,
    setBottomDrawerOpen,
    setInspectorOpen,
    openInspectorForStave,
    toggleGrid,
    setSnapToMm,
  } = useStudioStore();

  const trimmedProjectTitle = (projectTitle ?? '').trim();
  const trimmedCustomerName = (customerName ?? '').trim();
  const projectCustomerTooltip = [
    trimmedProjectTitle ? `پروژه: ${trimmedProjectTitle}` : '',
    trimmedCustomerName ? `کارفرما: ${trimmedCustomerName}` : '',
  ]
    .filter(Boolean)
    .join(' — ');

  const canShow3D = Boolean(has3DViewer || viewer3DSlot);
  const enteredNativeFsRef = useRef(false);
  const [inspectorWidthPx, setInspectorWidthPx] = useState<number>(INSPECTOR_DEFAULT_WIDTH_PX);
  const [isResizingInspector, setIsResizingInspector] = useState<boolean>(false);
  const [contextMenuTarget, setContextMenuTarget] = useState<StudioContextMenuTarget | null>(null);
  const resizeCleanupRef = useRef<(() => void) | null>(null);

  const handleStudioContextMenu = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    // Preserve native Copy/Paste context menu ONLY inside editable text inputs
    if (isNativeEditableTarget(e.target)) return;
    e.preventDefault();
    const el = e.target instanceof HTMLElement ? e.target : null;
    const rowEl = el?.closest<HTMLElement>('[data-ctx-row-id]');
    const faceEl = el?.closest<HTMLElement>('[data-ctx-face-id]');
    const surfaceEl = el?.closest<HTMLElement>('[data-ctx-surface]');
    setContextMenuTarget({
      x: e.clientX,
      y: e.clientY,
      rowId: rowEl?.getAttribute('data-ctx-row-id') ?? useStudioStore.getState().activeRowId,
      faceId: faceEl?.getAttribute('data-ctx-face-id') ?? null,
      surface: surfaceEl?.getAttribute('data-ctx-surface') ?? 'studio',
    });
  }, []);

  // Hydrate saved inspector width on mount
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = window.localStorage.getItem(INSPECTOR_WIDTH_STORAGE_KEY);
      if (saved) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed)) {
          setInspectorWidthPx(
            Math.max(INSPECTOR_MIN_WIDTH_PX, Math.min(INSPECTOR_MAX_WIDTH_PX, Math.round(parsed))),
          );
        }
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  useEffect(() => {
    return () => {
      resizeCleanupRef.current?.();
      resizeCleanupRef.current = null;
    };
  }, []);

  const handleInspectorResizeMouseDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      e.preventDefault();
      resizeCleanupRef.current?.();

      const startX = e.clientX;
      const startWidth = inspectorWidthPx;
      const prevCursor = document.body.style.cursor;
      const prevUserSelect = document.body.style.userSelect;
      let latestWidth = startWidth;

      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
      setIsResizingInspector(true);

      const onMouseMove = (ev: MouseEvent) => {
        const deltaX = ev.clientX - startX;
        const maxAllowed =
          typeof window !== 'undefined' && window.innerWidth > 0
            ? Math.max(
                INSPECTOR_MIN_WIDTH_PX,
                Math.min(INSPECTOR_MAX_WIDTH_PX, window.innerWidth - 380),
              )
            : INSPECTOR_MAX_WIDTH_PX;
        latestWidth = Math.max(
          INSPECTOR_MIN_WIDTH_PX,
          Math.min(maxAllowed, Math.round(startWidth + deltaX)),
        );
        setInspectorWidthPx(latestWidth);
      };

      const cleanup = () => {
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevUserSelect;
        setIsResizingInspector(false);
        resizeCleanupRef.current = null;
      };

      const onMouseUp = () => {
        cleanup();
        try {
          window.localStorage.setItem(INSPECTOR_WIDTH_STORAGE_KEY, String(latestWidth));
        } catch {
          // Ignore storage write errors
        }
      };

      resizeCleanupRef.current = cleanup;
      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    },
    [inspectorWidthPx],
  );

  const handleInspectorResizeReset = useCallback(() => {
    setInspectorWidthPx(INSPECTOR_DEFAULT_WIDTH_PX);
    try {
      window.localStorage.setItem(
        INSPECTOR_WIDTH_STORAGE_KEY,
        String(INSPECTOR_DEFAULT_WIDTH_PX),
      );
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const getFullscreenElement = (): Element | null => {
    if (typeof document === 'undefined') return null;
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
  };

  const requestBrowserFullscreen = useCallback(async () => {
    if (typeof document === 'undefined') return;
    const rootEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    try {
      if (typeof rootEl.requestFullscreen === 'function') {
        enteredNativeFsRef.current = true;
        await rootEl.requestFullscreen();
      } else if (typeof rootEl.webkitRequestFullscreen === 'function') {
        enteredNativeFsRef.current = true;
        await rootEl.webkitRequestFullscreen();
      }
    } catch {
      enteredNativeFsRef.current = false;
    }
  }, []);

  const exitBrowserFullscreen = useCallback(async () => {
    if (typeof document === 'undefined') return;
    const doc = document as Document & {
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    enteredNativeFsRef.current = false;
    if (!getFullscreenElement()) return;
    try {
      if (typeof doc.exitFullscreen === 'function') {
        await doc.exitFullscreen();
      } else if (typeof doc.webkitExitFullscreen === 'function') {
        await doc.webkitExitFullscreen();
      }
    } catch {
      // Ignore if fullscreen is not active or blocked
    }
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    if (isFullscreen) {
      toggleFullscreen(false);
      void exitBrowserFullscreen();
    } else {
      toggleFullscreen(true);
      void requestBrowserFullscreen();
    }
  }, [isFullscreen, toggleFullscreen, requestBrowserFullscreen, exitBrowserFullscreen]);

  // Sync Escape key & browser fullscreenchange so pressing Escape returns cleanly to normal mode
  useEffect(() => {
    const onFullscreenChange = () => {
      if (!getFullscreenElement() && useStudioStore.getState().isFullscreen) {
        enteredNativeFsRef.current = false;
        useStudioStore.getState().toggleFullscreen(false);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && useStudioStore.getState().isFullscreen && !getFullscreenElement()) {
        useStudioStore.getState().toggleFullscreen(false);
      }
    };

    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', onFullscreenChange);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  // Ensure fullscreen exits cleanly if DoorFacadeStudio unmounts while fullscreen is active
  useEffect(() => {
    return () => {
      if (enteredNativeFsRef.current && getFullscreenElement()) {
        void exitBrowserFullscreen();
      }
      if (useStudioStore.getState().isFullscreen) {
        useStudioStore.getState().toggleFullscreen(false);
      }
    };
  }, [exitBrowserFullscreen]);

  // Keep orderId aligned cleanly without resetting undo/selection state
  useEffect(() => {
    if (orderId && draft.orderId !== orderId) {
      setOrderId(orderId);
    }
  }, [orderId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reset to 2D if 3D slot disappears
  useEffect(() => {
    if (!canShow3D && activeViewport === '3D') {
      setActiveViewport('2D');
    }
  }, [canShow3D, activeViewport, setActiveViewport]);

  const ratio = LAYOUT_RATIOS[layoutMode];

  const activeStageNode =
    activeViewport === '3D' && canShow3D
      ? (viewer3DSlot ?? (
          <div className="flex h-full items-center justify-center p-4 text-xs text-[#c4c9d4]">
            نمای سه‌بعدی در حال آماده‌سازی...
          </div>
        ))
      : (stage2DSlot ?? (
          <div
            data-testid="stage-2d-placeholder"
            className="flex h-full flex-col items-center justify-center gap-1 p-6 text-center text-xs text-[#9ca3af]"
          >
            <Columns2 className="h-6 w-6 text-[#6b7280]" />
            <span>پیش‌نمایش زنده دو‌بعدی بوم (Stage 2D)</span>
          </div>
        ));

  const activeInspectorNode = inspectorSlot ?? (
    <div
      data-testid="inspector-placeholder"
      className="flex h-full flex-col items-center justify-center gap-1 p-4 text-center text-xs text-[#9ca3af]"
    >
      <Sliders className="h-5 w-5 text-[#6b7280]" />
      <span>بازرس تنظیمات مهندسی ردیف و ناحیه (Inspector)</span>
    </div>
  );

  return (
    <div
      dir="rtl"
      data-testid="door-facade-studio"
      data-layout-mode={layoutMode}
      data-fullscreen={isFullscreen ? 'true' : 'false'}
      style={CAD_CSS_VARS}
      onContextMenu={handleStudioContextMenu}
      className={`flex flex-col overflow-hidden rounded-lg border shadow-2xl ${CAD_THEME.shellBg} border-[#3a3d45] ${
        isFullscreen
          ? 'fixed inset-0 z-50 h-screen w-screen rounded-none'
          : 'h-[calc(100vh-116px)] min-h-[640px] max-h-[960px]'
      } ${className}`}
    >
      {/* Top Bar 1: AutoCAD / Photoshop Ribbon Strip */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 border-b px-2.5 py-1 text-[11px] ${CAD_THEME.ribbonBg}`}
      >
        {/* Right: CAD Mode + Grid & Snap Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-1 rounded bg-[#1c1e22] px-2 py-0.5 text-[10.5px] font-semibold text-[#7dd3fc]">
            <Ruler className="h-3.5 w-3.5" />
            <span>CAD استودیو</span>
          </div>

          {(trimmedProjectTitle || trimmedCustomerName) && (
            <div
              data-testid="studio-project-customer-badge"
              title={projectCustomerTooltip}
              className="flex items-center gap-1.5 rounded border border-[#40444e] bg-[#1c1e22] px-2 py-0.5 text-[10.5px] text-[#c4c9d4]"
            >
              {trimmedProjectTitle && (
                <span className="inline-flex items-center gap-1">
                  <Folder className="h-3 w-3 shrink-0 text-[#38bdf8]" />
                  <span>پروژه:</span>
                  <strong
                    data-testid="studio-header-project-title"
                    className="max-w-[160px] truncate font-semibold text-[#f3f4f6]"
                  >
                    {trimmedProjectTitle}
                  </strong>
                </span>
              )}
              {trimmedProjectTitle && trimmedCustomerName && (
                <span className="text-[#454a54]">|</span>
              )}
              {trimmedCustomerName && (
                <span className="inline-flex items-center gap-1">
                  <User className="h-3 w-3 shrink-0 text-amber-300" />
                  <span>کارفرما:</span>
                  <strong
                    data-testid="studio-header-customer-name"
                    className="max-w-[140px] truncate font-semibold text-[#f3f4f6]"
                  >
                    {trimmedCustomerName}
                  </strong>
                </span>
              )}
            </div>
          )}

          <div role="group" aria-label="حالت چیدمان استودیو" className="inline-flex gap-1">
            <PanelLeft className="my-auto h-3.5 w-3.5 text-[#9ca3af]" />
            {(Object.keys(LAYOUT_RATIOS) as StudioLayoutMode[]).map(mode => (
              <button
                key={mode}
                type="button"
                aria-pressed={layoutMode === mode}
                data-testid={`layout-mode-${mode}`}
                onClick={() => setLayoutMode(mode)}
                className={`rounded border px-2 py-0.5 text-[10.5px] transition ${
                  layoutMode === mode ? CAD_THEME.pillActive : CAD_THEME.pillIdle
                }`}
              >
                {LAYOUT_RATIOS[mode].labelFa}
              </button>
            ))}
          </div>

          <button
            type="button"
            data-testid="toggle-cad-grid"
            aria-pressed={showGrid}
            onClick={() => toggleGrid()}
            title="نمایش/مخفی کردن خط‌کش و گرید بوم"
            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10.5px] ${
              showGrid ? CAD_THEME.toolBtnActive : CAD_THEME.pillIdle
            }`}
          >
            <Grid className="h-3 w-3" />
            <span>گرید</span>
          </button>

          <label className="inline-flex items-center gap-1 rounded border border-[#40444e] bg-[#1c1e22] px-1.5 py-0.5 text-[10.5px] text-[#c4c9d4]">
            <Magnet className="h-3 w-3 text-amber-300" />
            <span>اسنپ:</span>
            <select
              aria-label="دقت اسنپ"
              value={snapToMm}
              onChange={e => setSnapToMm(Number(e.target.value))}
              className="bg-transparent font-mono text-[10.5px] text-[#f3f4f6] focus:outline-none"
            >
              <option value={0.1} className="bg-[#24262b]">0.1mm</option>
              <option value={1} className="bg-[#24262b]">1mm</option>
              <option value={5} className="bg-[#24262b]">5mm</option>
              <option value={10} className="bg-[#24262b]">10mm</option>
            </select>
          </label>
        </div>

        {/* Center: Primary 2D / 3D Viewport Switcher */}
        <div className="flex items-center gap-1.5">
          {canShow3D && (
            <div
              role="tablist"
              aria-label="تغییر نمای دو‌بعدی و سه‌بعدی"
              className="inline-flex overflow-hidden rounded border border-[#454a54] bg-[#1c1e22] p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeViewport === '2D'}
                onClick={() => setActiveViewport('2D')}
                className={`rounded px-2.5 py-0.5 text-[11px] font-medium transition ${
                  activeViewport === '2D'
                    ? 'bg-[#0284c7] text-white'
                    : 'text-[#c4c9d4] hover:text-white'
                }`}
              >
                نمای 2D
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeViewport === '3D'}
                onClick={() => setActiveViewport('3D')}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-0.5 text-[11px] font-medium transition ${
                  activeViewport === '3D'
                    ? 'bg-[#0284c7] text-white'
                    : 'text-[#c4c9d4] hover:text-white'
                }`}
              >
                <Box className="h-3 w-3" />
                نمای 3D
              </button>
            </div>
          )}
        </div>

        {/* Left: Inspector Toggle + Drawer Collapse + Fullscreen */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="toggle-inspector-btn"
            aria-expanded={isInspectorOpen}
            onClick={() => setInspectorOpen(!isInspectorOpen)}
            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10.5px] transition ${
              isInspectorOpen ? CAD_THEME.toolBtnActive : CAD_THEME.pillIdle
            }`}
          >
            <Sliders className="h-3 w-3" />
            <span>{isInspectorOpen ? 'بستن تکمیل خصایص' : 'تکمیل خصایص'}</span>
          </button>

          <button
            type="button"
            onClick={() => setBottomDrawerOpen(!isBottomDrawerOpen)}
            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10.5px] ${
              isBottomDrawerOpen ? CAD_THEME.toolBtnActive : CAD_THEME.pillIdle
            }`}
          >
            <PanelBottom className="h-3 w-3" />
            <span>{isBottomDrawerOpen ? 'جمع‌کردن جدول' : 'نمایش جدول'}</span>
          </button>

          <button
            type="button"
            aria-label={isFullscreen ? 'خروج از تمام‌صفحه' : 'تمام‌صفحه'}
            data-testid="fullscreen-toggle"
            onClick={handleToggleFullscreen}
            className="inline-flex items-center gap-1 rounded border border-[#454a54] bg-[#2e3138] px-2 py-0.5 text-[10.5px] text-[#f3f4f6] hover:bg-[#383c45]"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="h-3 w-3" />
                <span>خروج از تمام‌صفحه</span>
              </>
            ) : (
              <>
                <Maximize2 className="h-3 w-3" />
                <span>تمام‌صفحه</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Top Bar 2: Photoshop-Style Contextual Project Defaults & Options Strip */}
      <ProjectDefaultsBar autosaveStatus={autosaveStatus} />

      {/* Main 3-Column AutoCAD / Photoshop Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* RIGHT DOCK: Vertical Compact CAD Tool Strip */}
        <StudioToolDockRight />

        {/* CENTER WORKSPACE: Hero Preview Canvas + Collapsible Bottom Parts Sheet */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-[#1a1b1f]">
          <div
            data-testid="visual-panel-wrapper"
            data-target-size={ratio.visualPct}
            className="min-h-0 flex-1 overflow-auto p-1.5"
          >
            {activeStageNode}
          </div>

          <div
            data-testid="grid-panel-wrapper"
            data-target-size={ratio.gridPct}
            className={
              isBottomDrawerOpen
                ? `${ratio.drawerHeightClass} shrink-0 overflow-hidden border-t border-[#3a3d45]`
                : 'hidden'
            }
          >
            <StudioCommandGrid />
          </div>
        </div>

        {isInspectorOpen && (
          <>
            {/* RESIZE HANDLE: Drag horizontally with mouse to widen/narrow Left Dock */}
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="تغییر عرض پنل سمت چپ"
              aria-valuenow={inspectorWidthPx}
              aria-valuemin={INSPECTOR_MIN_WIDTH_PX}
              aria-valuemax={INSPECTOR_MAX_WIDTH_PX}
              data-testid="inspector-resize-handle"
              onMouseDown={handleInspectorResizeMouseDown}
              onDoubleClick={handleInspectorResizeReset}
              title="برای تغییر عرض پنل چپ به راست/چپ بکشید (دابل‌کلیک: بازگشت به اندازه پیش‌فرض)"
              className={`flex w-1.5 shrink-0 cursor-col-resize items-center justify-center border-r border-[#3a3d45] transition-colors ${
                isResizingInspector
                  ? 'bg-[#38bdf8]'
                  : 'bg-[#2a2d34] hover:bg-[#38bdf8]/70'
              }`}
            >
              <span className="h-8 w-0.5 rounded-full bg-[#6b7280]" />
            </div>

            {/* LEFT DOCK: Resizable Context-Aware Engineering Properties Inspector (Default-Closed Progressive Disclosure) */}
            <div
              data-testid="inspector-dock"
              style={{ width: `${inspectorWidthPx}px` }}
              className="shrink-0 overflow-hidden bg-[#24262b]"
            >
              <div className="h-full overflow-hidden p-1">{activeInspectorNode}</div>
            </div>
          </>
        )}
      </div>

      {/* Bottom AutoCAD Status & Command Strip */}
      <StudioBottomBar onEnterNesting={onEnterNesting} />

      {/* Custom App Right-Click Context Menu */}
      <StudioContextMenu
        target={contextMenuTarget}
        onClose={() => setContextMenuTarget(null)}
        onToggleFullscreen={handleToggleFullscreen}
        has3DViewer={canShow3D}
      />
    </div>
  );
}
