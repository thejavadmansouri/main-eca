'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ParametricAssemblySpec,
  StaveSpec,
  StudioColumnRowSpec,
  StudioCompositeProjectSpec,
} from '@warehouse-os/wood-engine';
import {
  AlertTriangle,
  Box,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Columns2,
  Folder,
  Grid,
  Magnet,
  Maximize2,
  Minimize2,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Pencil,
  Ruler,
  Save,
  Settings,
  Shapes,
  ShoppingCart,
  Sliders,
  SplitSquareHorizontal,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { CAD_CSS_VARS, CAD_THEME } from './cad-theme';
import { ProjectDefaultsBar, type AutosaveStatus } from './ProjectDefaultsBar';
import { StudioBottomBar } from './StudioBottomBar';
import { CadTip } from './StudioTooltip';
import { StudioCommandGrid } from './StudioCommandGrid';
import { StudioOutliner } from './StudioOutliner';
import { StudioPairRelationPanel } from './StudioPairRelationPanel';
import {
  isNativeEditableTarget,
  StudioContextMenu,
  type StudioContextMenuTarget,
} from './StudioContextMenu';
import { StudioToolDockRight } from './StudioToolDockRight';
import { StudioDocumentTabBar } from './StudioDocumentTabBar';
import { useShapeStudioStore } from './shape-studio/shape-studio-store';
import { ShapeStudioWorkspace } from './shape-studio/ShapeStudioWorkspace';
import {
  applyCopyFaceToAllFacesMacro,
  applyDrawerStackSplitterMacro,
  applyMirrorSplitMacro,
} from './studio-macros';
import { createPresetRow, type StudioPresetId } from './studio-presets';
import { useStudioStore, type StudioLayoutMode } from './studio-store';
import { WorkshopSettingsDrawer } from './WorkshopSettingsDrawer';

export interface DoorFacadeStudioProps {
  orderId?: string;
  projectTitle?: string;
  customerName?: string;
  className?: string;
  onEnterNesting?: () => void;
  autosaveStatus?: AutosaveStatus;
  lastSavedAtIso?: string | null;
  saveErrorMessage?: string | null;
  conflictMessage?: string | null;
  onProjectTitleChange?: (title: string) => void;
  onManualSave?: () => void;
  onRetrySave?: () => void;
  onReloadConflict?: () => void;
  onOverwriteConflict?: () => void;
  onOpenAssignCustomer?: () => void;
  onOpenConvertOrder?: () => void;
  onOpenWorkshopSettings?: () => void;
  onOpenProjectSettings?: () => void;
  onOpenStartScreen?: () => void;
  stage2DSlot?: React.ReactNode;
  inspectorSlot?: React.ReactNode;
  viewer3DSlot?: React.ReactNode;
  has3DViewer?: boolean;
}

const INSPECTOR_DEFAULT_WIDTH_PX = 340;
const OUTLINER_DEFAULT_HEIGHT_PX = 200;
const OUTLINER_MIN_HEIGHT_PX = 110;
const OUTLINER_MAX_HEIGHT_PX = 480;
const INSPECTOR_MIN_WIDTH_PX = 260;
const INSPECTOR_MAX_WIDTH_PX = 680;
const INSPECTOR_WIDTH_STORAGE_KEY = 'kardo-studio-inspector-width-px';
const BOTTOM_DRAWER_MIN_HEIGHT_PX = 120;
const BOTTOM_DRAWER_DEFAULT_HEIGHT_PX = 260;
const BOTTOM_DRAWER_MAX_HEIGHT_FALLBACK_PX = 680;
const BOTTOM_DRAWER_STEP_PX = 80;
const BOTTOM_DRAWER_HEIGHT_STORAGE_KEY = 'kardo-studio-bottom-drawer-height-px';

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
  lastSavedAtIso = null,
  saveErrorMessage = null,
  conflictMessage = null,
  onProjectTitleChange,
  onManualSave,
  onRetrySave,
  onReloadConflict,
  onOverwriteConflict,
  onOpenAssignCustomer,
  onOpenConvertOrder,
  onOpenWorkshopSettings,
  onOpenProjectSettings,
  onOpenStartScreen,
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
    isShapeStudioOpen,
    showGrid,
    snapToMm,
    setLayoutMode,
    toggleFullscreen,
    setOrderId,
    setProjectTitle,
    setActiveFace,
    setActiveViewport,
    setBottomDrawerOpen,
    setInspectorOpen,
    setShapeStudioOpen,
    toggleShapeStudio,
    openInspectorForStave,
    toggleGrid,
    setSnapToMm,
  } = useStudioStore();

  const resolvedProjectTitle = (projectTitle ?? draft.projectTitle ?? '').trim();
  const trimmedProjectTitle = resolvedProjectTitle;
  const trimmedCustomerName = (customerName ?? draft.customerLink?.customerName ?? '').trim();
  const projectCustomerTooltip = [
    trimmedProjectTitle ? `پروژه: ${trimmedProjectTitle}` : '',
    trimmedCustomerName ? `کارفرما: ${trimmedCustomerName}` : '',
  ]
    .filter(Boolean)
    .join(' — ');

  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(resolvedProjectTitle || 'پروژه جدید');
  const [titleError, setTitleError] = useState<string | null>(null);
  const [isRightDockOpen, setIsRightDockOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'workshop' | 'project'>('project');
  const [openMenu, setOpenMenu] = useState<'file' | 'edit' | 'view' | 'insert' | 'tools' | null>(null);
  const menuBarRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuBarRef.current && !menuBarRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [openMenu]);

  const handleInsertMenuPreset = useCallback((presetId: StudioPresetId) => {
    const st = useStudioStore.getState();
    const thicknessMm = st.draft.projectDefaults?.thicknessMm ?? 18;
    const row = createPresetRow(presetId, { rowOrder: st.draft.rows.length, thicknessMm });
    st.addRow(row);
    if (row.kind === 'CURVE_ARCH') st.setStage2DViewMode('seam_plan');
    else if (row.kind === 'COLUMN') st.setStage2DViewMode('combined_3view');
    else st.setStage2DViewMode('blueprint');
    setOpenMenu(null);
  }, []);

  useEffect(() => {
    if (!isEditingTitle) {
      setTitleDraft(resolvedProjectTitle || 'پروژه جدید');
    }
  }, [resolvedProjectTitle, isEditingTitle]);

  const commitInlineTitle = useCallback(() => {
    const trimmed = titleDraft.trim();
    if (!trimmed) {
      setTitleError('عنوان پروژه نمی‌تواند خالی باشد.');
      return;
    }
    setTitleError(null);
    setProjectTitle(trimmed);
    onProjectTitleChange?.(trimmed);
    setIsEditingTitle(false);
  }, [titleDraft, setProjectTitle, onProjectTitleChange]);

  const cancelInlineTitle = useCallback(() => {
    setTitleError(null);
    setTitleDraft(resolvedProjectTitle || 'پروژه جدید');
    setIsEditingTitle(false);
  }, [resolvedProjectTitle]);

  const canShow3D = Boolean(has3DViewer || viewer3DSlot);
  const enteredNativeFsRef = useRef(false);
  const [inspectorWidthPx, setInspectorWidthPx] = useState<number>(INSPECTOR_DEFAULT_WIDTH_PX);
  const [viewportWidth, setViewportWidth] = useState<number | null>(() =>
    typeof window !== 'undefined' ? window.innerWidth : null,
  );
  const [isResizingInspector, setIsResizingInspector] = useState<boolean>(false);
  const [contextMenuTarget, setContextMenuTarget] = useState<StudioContextMenuTarget | null>(null);
  const resizeCleanupRef = useRef<(() => void) | null>(null);
  const [isOutlinerOpen, setIsOutlinerOpen] = useState<boolean>(true);
  const [outlinerHeightPx, setOutlinerHeightPx] = useState<number>(OUTLINER_DEFAULT_HEIGHT_PX);
  const outlinerResizeCleanupRef = useRef<(() => void) | null>(null);
  const centerWorkspaceRef = useRef<HTMLDivElement | null>(null);
  const bottomDrawerRef = useRef<HTMLDivElement | null>(null);
  const [bottomDrawerHeightPx, setBottomDrawerHeightPx] = useState<number | null>(null);
  const [isResizingBottomDrawer, setIsResizingBottomDrawer] = useState<boolean>(false);
  const [isBottomDrawerMaximized, setIsBottomDrawerMaximized] = useState<boolean>(false);
  const bottomDrawerRestoreHeightRef = useRef<number | null>(null);
  const bottomDrawerResizeCleanupRef = useRef<(() => void) | null>(null);
  const prevLayoutModeRef = useRef<StudioLayoutMode>(layoutMode);

  useEffect(() => {
    return () => {
      outlinerResizeCleanupRef.current?.();
      outlinerResizeCleanupRef.current = null;
      bottomDrawerResizeCleanupRef.current?.();
      bottomDrawerResizeCleanupRef.current = null;
    };
  }, []);

  // Hydrate saved bottom drawer height on mount
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = window.localStorage.getItem(BOTTOM_DRAWER_HEIGHT_STORAGE_KEY);
      if (saved) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed) && parsed >= BOTTOM_DRAWER_MIN_HEIGHT_PX) {
          setBottomDrawerHeightPx(Math.round(parsed));
        }
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  // Reset custom drawer height when user explicitly switches layout preset
  useEffect(() => {
    if (prevLayoutModeRef.current !== layoutMode) {
      prevLayoutModeRef.current = layoutMode;
      setBottomDrawerHeightPx(null);
      setIsBottomDrawerMaximized(false);
      try {
        window.localStorage.removeItem(BOTTOM_DRAWER_HEIGHT_STORAGE_KEY);
      } catch {
        // Ignore storage write errors
      }
    }
  }, [layoutMode]);

  const getBottomDrawerMaxHeight = useCallback(() => {
    const wsH = centerWorkspaceRef.current?.clientHeight ?? 0;
    if (wsH > BOTTOM_DRAWER_MIN_HEIGHT_PX + 96) {
      return Math.max(BOTTOM_DRAWER_MIN_HEIGHT_PX, Math.round(wsH - 96));
    }
    return BOTTOM_DRAWER_MAX_HEIGHT_FALLBACK_PX;
  }, []);

  const persistBottomDrawerHeight = useCallback((nextPx: number | null) => {
    try {
      if (nextPx === null) {
        window.localStorage.removeItem(BOTTOM_DRAWER_HEIGHT_STORAGE_KEY);
      } else {
        window.localStorage.setItem(BOTTOM_DRAWER_HEIGHT_STORAGE_KEY, String(nextPx));
      }
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const getCurrentBottomDrawerHeight = useCallback(() => {
    if (bottomDrawerHeightPx !== null) return bottomDrawerHeightPx;
    const measured = bottomDrawerRef.current?.getBoundingClientRect().height ?? 0;
    return measured > 0 ? Math.round(measured) : BOTTOM_DRAWER_DEFAULT_HEIGHT_PX;
  }, [bottomDrawerHeightPx]);

  const startBottomDrawerResize = useCallback(
    (startY: number, openIfClosed = false) => {
      bottomDrawerResizeCleanupRef.current?.();
      const startHeight = openIfClosed
        ? BOTTOM_DRAWER_MIN_HEIGHT_PX
        : getCurrentBottomDrawerHeight();
      if (openIfClosed && !isBottomDrawerOpen) {
        setBottomDrawerOpen(true);
      }
      const prevCursor = document.body.style.cursor;
      const prevUserSelect = document.body.style.userSelect;
      let latestHeight = startHeight;

      document.body.style.cursor = 'row-resize';
      document.body.style.userSelect = 'none';
      setIsResizingBottomDrawer(true);
      setIsBottomDrawerMaximized(false);

      const updateFromClientY = (clientY: number) => {
        const maxAllowed = getBottomDrawerMaxHeight();
        // Dragging UP (clientY decreases) makes the bottom drawer TALLER
        const deltaY = startY - clientY;
        latestHeight = Math.max(
          BOTTOM_DRAWER_MIN_HEIGHT_PX,
          Math.min(maxAllowed, Math.round(startHeight + deltaY)),
        );
        setBottomDrawerHeightPx(latestHeight);
      };

      const onMouseMove = (ev: MouseEvent) => updateFromClientY(ev.clientY);
      const onTouchMove = (ev: TouchEvent) => {
        const touch = ev.touches[0];
        if (touch) updateFromClientY(touch.clientY);
      };

      const cleanup = () => {
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onEnd);
        window.removeEventListener('touchmove', onTouchMove);
        window.removeEventListener('touchend', onEnd);
        window.removeEventListener('touchcancel', onEnd);
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevUserSelect;
        setIsResizingBottomDrawer(false);
        bottomDrawerResizeCleanupRef.current = null;
      };

      const onEnd = () => {
        cleanup();
        persistBottomDrawerHeight(latestHeight);
      };

      bottomDrawerResizeCleanupRef.current = cleanup;
      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onEnd);
      window.addEventListener('touchmove', onTouchMove, { passive: true });
      window.addEventListener('touchend', onEnd);
      window.addEventListener('touchcancel', onEnd);
    },
    [
      getCurrentBottomDrawerHeight,
      getBottomDrawerMaxHeight,
      isBottomDrawerOpen,
      persistBottomDrawerHeight,
      setBottomDrawerOpen,
    ],
  );

  const handleBottomDrawerResizeMouseDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      startBottomDrawerResize(e.clientY, false);
    },
    [startBottomDrawerResize],
  );

  const handleBottomDrawerResizeTouchStart = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      const touch = e.touches[0];
      if (!touch) return;
      startBottomDrawerResize(touch.clientY, false);
    },
    [startBottomDrawerResize],
  );

  const handleBottomDrawerStepResize = useCallback(
    (deltaPx: number) => {
      const current = getCurrentBottomDrawerHeight();
      const maxAllowed = getBottomDrawerMaxHeight();
      const next = Math.max(
        BOTTOM_DRAWER_MIN_HEIGHT_PX,
        Math.min(maxAllowed, Math.round(current + deltaPx)),
      );
      setIsBottomDrawerMaximized(next >= maxAllowed - 4);
      setBottomDrawerHeightPx(next);
      persistBottomDrawerHeight(next);
    },
    [getCurrentBottomDrawerHeight, getBottomDrawerMaxHeight, persistBottomDrawerHeight],
  );

  const handleBottomDrawerToggleMaximize = useCallback(() => {
    const maxAllowed = getBottomDrawerMaxHeight();
    if (isBottomDrawerMaximized) {
      const restored = bottomDrawerRestoreHeightRef.current;
      setIsBottomDrawerMaximized(false);
      setBottomDrawerHeightPx(restored);
      persistBottomDrawerHeight(restored);
    } else {
      bottomDrawerRestoreHeightRef.current = bottomDrawerHeightPx;
      setIsBottomDrawerMaximized(true);
      setBottomDrawerHeightPx(maxAllowed);
      persistBottomDrawerHeight(maxAllowed);
    }
  }, [
    bottomDrawerHeightPx,
    getBottomDrawerMaxHeight,
    isBottomDrawerMaximized,
    persistBottomDrawerHeight,
  ]);

  const handleBottomDrawerResetHeight = useCallback(() => {
    setIsBottomDrawerMaximized(false);
    setBottomDrawerHeightPx(null);
    persistBottomDrawerHeight(null);
  }, [persistBottomDrawerHeight]);

  const handleOutlinerResizeMouseDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      e.preventDefault();
      outlinerResizeCleanupRef.current?.();
      const startY = e.clientY;
      const startHeight = outlinerHeightPx;
      const prevCursor = document.body.style.cursor;
      const prevUserSelect = document.body.style.userSelect;
      document.body.style.cursor = 'row-resize';
      document.body.style.userSelect = 'none';
      const onMouseMove = (ev: MouseEvent) => {
        const next = Math.round(startHeight + (ev.clientY - startY));
        setOutlinerHeightPx(
          Math.max(OUTLINER_MIN_HEIGHT_PX, Math.min(OUTLINER_MAX_HEIGHT_PX, next)),
        );
      };
      const cleanup = () => {
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', cleanup);
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevUserSelect;
        outlinerResizeCleanupRef.current = null;
      };
      outlinerResizeCleanupRef.current = cleanup;
      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', cleanup);
    },
    [outlinerHeightPx],
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setViewportWidth(window.innerWidth);
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const effectiveInspectorWidthPx =
    viewportWidth !== null && viewportWidth < 960
      ? Math.min(inspectorWidthPx, Math.max(200, Math.floor(viewportWidth * 0.42)))
      : inspectorWidthPx;

  const handleStudioContextMenu = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    // Preserve native Copy/Paste context menu ONLY inside editable text inputs
    if (isNativeEditableTarget(e.target)) return;
    e.preventDefault();
    const el = e.target instanceof HTMLElement ? e.target : null;
    const colHeaderEl = el?.closest<HTMLElement>('th[data-ctx-col-key]');
    const rowEl = el?.closest<HTMLElement>('[data-ctx-row-id]');
    const cellOptEl = el?.closest<HTMLElement>('[data-ctx-cell-opt]');
    const staveEl = el?.closest<HTMLElement>('[data-ctx-stave-id]');
    const faceEl = el?.closest<HTMLElement>('[data-ctx-face-id]');
    const surfaceEl = el?.closest<HTMLElement>('[data-ctx-surface]');

    if (colHeaderEl && !rowEl) {
      setContextMenuTarget({
        x: e.clientX,
        y: e.clientY,
        rowId: null,
        faceId: null,
        staveId: null,
        colKey: colHeaderEl.getAttribute('data-ctx-col-key'),
        cellOptionId: null,
        surface: 'grid-header',
      });
      return;
    }

    setContextMenuTarget({
      x: e.clientX,
      y: e.clientY,
      rowId: rowEl?.getAttribute('data-ctx-row-id') ?? useStudioStore.getState().activeRowId,
      faceId: faceEl?.getAttribute('data-ctx-face-id') ?? null,
      staveId: staveEl?.getAttribute('data-ctx-stave-id') ?? null,
      colKey: cellOptEl?.getAttribute('data-ctx-col-key') ?? null,
      cellOptionId: cellOptEl?.getAttribute('data-ctx-cell-opt') ?? null,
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

  // Keyboard Undo / Redo: Ctrl/Cmd+Z = undo, Ctrl/Cmd+Y or Ctrl/Cmd+Shift+Z = redo.
  // Uses `e.code` so it also works on the Persian keyboard layout, and leaves native
  // text undo untouched while typing inside inputs, selects, textareas or editable text.
  useEffect(() => {
    const onUndoRedoKey = (e: KeyboardEvent) => {
      if (useStudioStore.getState().isShapeStudioOpen) return;
      if (e.defaultPrevented || e.altKey) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      if (isNativeEditableTarget(e.target)) return;
      const isZ = e.code === 'KeyZ';
      const isY = e.code === 'KeyY';
      if (!isZ && !isY) return;
      const store = useStudioStore.getState();
      if (isY || (isZ && e.shiftKey)) {
        if (store.canRedo()) {
          e.preventDefault();
          store.redo();
        }
        return;
      }
      if (store.canUndo()) {
        e.preventDefault();
        store.undo();
      }
    };
    window.addEventListener('keydown', onUndoRedoKey);
    return () => window.removeEventListener('keydown', onUndoRedoKey);
  }, []);

  // Keep orderId aligned cleanly without resetting undo/selection state
  useEffect(() => {
    if (orderId && draft.orderId !== orderId) {
      setOrderId(orderId);
    }
  }, [orderId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keyboard CAD shortcuts (G: grid, 1/2/3: Split/2D/3D, Escape: close menus)
  useEffect(() => {
    const onCadKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === 'Escape') {
        if (openMenu) {
          setOpenMenu(null);
          return;
        }
        const st = useStudioStore.getState();
        if (st.selectedPartPair || st.pairAnchorPart || st.activeTool === 'pair_connect') {
          st.clearSelectedPartPair();
          return;
        }
      }
      if (e.ctrlKey || e.metaKey || e.altKey || isNativeEditableTarget(e.target)) return;
      if (e.code === 'KeyG') {
        useStudioStore.getState().toggleGrid();
      } else if (e.key === '1' && canShow3D) {
        useStudioStore.getState().setActiveViewport('SPLIT');
      } else if (e.key === '2') {
        useStudioStore.getState().setActiveViewport('2D');
      } else if (e.key === '3' && canShow3D) {
        useStudioStore.getState().setActiveViewport('3D');
      }
    };
    window.addEventListener('keydown', onCadKey);
    return () => window.removeEventListener('keydown', onCadKey);
  }, [canShow3D, openMenu]);

  // Reset to 2D if 3D slot disappears
  useEffect(() => {
    if (!canShow3D && (activeViewport === '3D' || activeViewport === 'SPLIT')) {
      setActiveViewport('2D');
    }
  }, [canShow3D, activeViewport, setActiveViewport]);

  const ratio = LAYOUT_RATIOS[layoutMode];

  const activeRow = useMemo(
    () => draft.rows.find(r => r.studioRowId === activeRowId) ?? draft.rows[0] ?? null,
    [draft.rows, activeRowId],
  );

  const neighborChips = useMemo(() => {
    if (!activeRow) return [];
    if (activeRow.kind === 'COMPOSITE_PROJECT') {
      const sp = activeRow.spec as unknown as StudioCompositeProjectSpec;
      return (sp?.subItems ?? [])
        .filter(s => s.kind !== 'ACCESSORY')
        .map(s => ({ id: s.subItemId, label: s.label ?? s.subItemId }));
    }
    if (activeRow.kind === 'PARAMETRIC_ASSEMBLY') {
      const asm = activeRow.spec as unknown as ParametricAssemblySpec;
      return (asm?.parts ?? []).map(p => ({ id: `part:${p.partId}:FRONT`, label: p.label }));
    }
    if (activeRow.kind === 'COLUMN') {
      const cs = (activeRow.spec as StudioColumnRowSpec)?.columnSpec as
        | { staves?: StaveSpec[] }
        | undefined;
      return (cs?.staves ?? []).map(s => ({ id: s.id, label: s.label ?? s.id }));
    }
    return [];
  }, [activeRow]);

  const activeStageNode =
    activeViewport === 'SPLIT' && canShow3D ? (
      <div
        data-testid="studio-split-viewport"
        className="grid h-full min-h-0 w-full grid-cols-1 gap-1 lg:grid-cols-2"
      >
        <div className="min-h-0 min-w-0 overflow-hidden border border-[#141517] bg-[#18191c]">
          {viewer3DSlot ?? (
            <div className="flex h-full items-center justify-center p-4 text-xs text-[#b2b5bd]">
              نمای سه‌بعدی در حال آماده‌سازی...
            </div>
          )}
        </div>
        <div className="min-h-0 min-w-0 overflow-hidden border border-[#141517] bg-[#18191c]">
          {stage2DSlot ?? (
            <div
              data-testid="stage-2d-placeholder"
              className="flex h-full flex-col items-center justify-center gap-1 p-6 text-center text-xs text-[#7d818b]"
            >
              <Columns2 className="h-5 w-5 text-[#7d818b]" />
              <span>پیش‌نمایش زنده دو‌بعدی بوم (Stage 2D)</span>
            </div>
          )}
        </div>
      </div>
    ) : activeViewport === '3D' && canShow3D
      ? (viewer3DSlot ?? (
          <div className="flex h-full items-center justify-center p-4 text-xs text-[#b2b5bd]">
            نمای سه‌بعدی در حال آماده‌سازی...
          </div>
        ))
      : (stage2DSlot ?? (
          <div
            data-testid="stage-2d-placeholder"
            className="flex h-full flex-col items-center justify-center gap-1 p-6 text-center text-xs text-[#7d818b]"
          >
            <Columns2 className="h-5 w-5 text-[#7d818b]" />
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
      className={`flex w-full min-w-0 max-w-full flex-col overflow-hidden overflow-x-hidden rounded-[3px] border shadow-2xl ${CAD_THEME.shellBg} border-[#141517] ${
        isFullscreen
          ? 'fixed inset-0 z-50 h-screen w-screen rounded-none'
          : 'h-[calc(100vh-88px)] min-h-[640px] max-h-[980px]'
      } ${className}`}
    >
      {/* Top Bar 1: AutoCAD Desktop Menu Bar + Single Mode Switcher + Monochrome QAT */}
      <div
        ref={menuBarRef}
        className={`relative z-50 flex min-h-[28px] w-full min-w-0 max-w-full flex-wrap items-center justify-between gap-1.5 border-b px-2 py-0.5 text-[9.5px] ${CAD_THEME.ribbonBg}`}
      >
        {/* Right: CAD Mark + Working Desktop Menus + Project Title + Compact Grid/Snap */}
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1">
          <div className="flex h-[22px] items-center gap-1 border-l border-[#3c3e45] pl-2 text-[10px] font-bold text-white">
            <Ruler className="h-3 w-3 text-[#5ca7f8]" />
            <span>کاردو CAD</span>
          </div>

          {/* Desktop Application Menus (AutoCAD / Photoshop Standard) */}
          <nav aria-label="منوی اصلی استودیو" className="hidden items-center gap-0.5 md:flex">
            {(
              [
                ['file', 'پرونده'],
                ['edit', 'ویرایش'],
                ['view', 'نما'],
                ['insert', 'درج'],
                ['tools', 'ابزار'],
              ] as const
            ).map(([menuId, labelFa]) => (
              <div key={menuId} className="relative">
                <button
                  type="button"
                  data-testid={`studio-menu-${menuId}`}
                  aria-expanded={openMenu === menuId}
                  onClick={() => setOpenMenu(prev => (prev === menuId ? null : menuId))}
                  className={`h-[22px] rounded-[2px] border px-1.5 text-[9.5px] transition ${
                    openMenu === menuId
                      ? 'border-[#4a4d55] bg-[#3d4047] text-white'
                      : 'border-transparent text-[#e8e9ec] hover:border-[#4a4d55] hover:bg-[#3d4047]'
                  }`}
                >
                  {labelFa}
                </button>
                {openMenu === menuId && (
                  <div
                    role="menu"
                    data-testid={`studio-menu-dropdown-${menuId}`}
                    className="absolute right-0 top-[24px] z-[130] min-w-[184px] border border-[#4a4d55] bg-[#25262a] py-0.5 text-[9.5px] text-[#e8e9ec] shadow-2xl"
                  >
                    {menuId === 'file' && (
                      <>
                        {onOpenStartScreen && (
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenu(null);
                              onOpenStartScreen();
                            }}
                            className="flex h-6 w-full items-center justify-between px-2.5 text-right hover:bg-[#114c86] hover:text-white"
                          >
                            <span>مدیریت پروژه‌ها...</span>
                          </button>
                        )}
                        {onManualSave && (
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenu(null);
                              onManualSave();
                            }}
                            className="flex h-6 w-full items-center justify-between px-2.5 text-right hover:bg-[#114c86] hover:text-white"
                          >
                            <span>ذخیره پروژه</span>
                            <span className="font-mono text-[9.5px] text-[#8a8e99]">Ctrl+S</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenu(null);
                            if (onOpenWorkshopSettings) onOpenWorkshopSettings();
                            else {
                              setSettingsTab('workshop');
                              setSettingsOpen(true);
                            }
                          }}
                          className="flex h-6 w-full items-center justify-between px-2.5 text-right hover:bg-[#114c86] hover:text-white"
                        >
                          <span>تنظیمات کارگاه و ورق...</span>
                        </button>
                        {onEnterNesting && (
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenu(null);
                              onEnterNesting();
                            }}
                            className="flex h-6 w-full items-center justify-between px-2.5 text-right hover:bg-[#114c86] hover:text-white"
                          >
                            <span>چیدمان و برش ورق (Nesting)</span>
                          </button>
                        )}
                        {onOpenConvertOrder && (
                          <>
                            <div className="my-1 h-px bg-[#3a3c43]" />
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenu(null);
                                onOpenConvertOrder();
                              }}
                              className="flex h-6 w-full items-center justify-between px-2.5 text-right hover:bg-[#114c86] hover:text-white"
                            >
                              <span>تبدیل به سفارش تولید...</span>
                            </button>
                          </>
                        )}
                      </>
                    )}
                    {menuId === 'edit' && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            (isShapeStudioOpen ? useShapeStudioStore.getState() : useStudioStore.getState()).undo();
                            setOpenMenu(null);
                          }}
                          className="flex h-6 w-full items-center justify-between px-2.5 text-right hover:bg-[#114c86] hover:text-white"
                        >
                          <span>بازگشت (Undo)</span>
                          <span className="font-mono text-[9.5px] text-[#8a8e99]">Ctrl+Z</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            (isShapeStudioOpen ? useShapeStudioStore.getState() : useStudioStore.getState()).redo();
                            setOpenMenu(null);
                          }}
                          className="flex h-6 w-full items-center justify-between px-2.5 text-right hover:bg-[#114c86] hover:text-white"
                        >
                          <span>تکرار (Redo)</span>
                          <span className="font-mono text-[9.5px] text-[#8a8e99]">Ctrl+Y</span>
                        </button>
                        <div className="my-1 h-px bg-[#3a3c43]" />
                        <button
                          type="button"
                          onClick={() => {
                            applyCopyFaceToAllFacesMacro(useStudioStore.getState());
                            setOpenMenu(null);
                          }}
                          className="flex h-6 w-full items-center justify-between px-2.5 text-right hover:bg-[#114c86] hover:text-white"
                        >
                          <span>کپی طرح وجه به همه وجوه ستون</span>
                        </button>
                      </>
                    )}
                    {menuId === 'view' && (
                      <>
                        {canShow3D && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveViewport('SPLIT');
                              setOpenMenu(null);
                            }}
                            className="flex h-6 w-full items-center justify-between px-2.5 text-right hover:bg-[#114c86] hover:text-white"
                          >
                            <span>دونما هم‌زمان (2D + 3D)</span>
                            <span className="font-mono text-[9.5px] text-[#8a8e99]">1</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setActiveViewport('2D');
                            setOpenMenu(null);
                          }}
                          className="flex h-6 w-full items-center justify-between px-2.5 text-right hover:bg-[#114c86] hover:text-white"
                        >
                          <span>نمای دوبعدی فنی (2D)</span>
                          <span className="font-mono text-[9.5px] text-[#8a8e99]">2</span>
                        </button>
                        {canShow3D && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveViewport('3D');
                              setOpenMenu(null);
                            }}
                            className="flex h-6 w-full items-center justify-between px-2.5 text-right hover:bg-[#114c86] hover:text-white"
                          >
                            <span>نمای سه‌بعدی (3D)</span>
                            <span className="font-mono text-[9.5px] text-[#8a8e99]">3</span>
                          </button>
                        )}
                        <div className="my-1 h-px bg-[#3a3c43]" />
                        <button
                          type="button"
                          onClick={() => {
                            toggleGrid();
                            setOpenMenu(null);
                          }}
                          className="flex h-6 w-full items-center justify-between px-2.5 text-right hover:bg-[#114c86] hover:text-white"
                        >
                          <span>گرید بوم ({showGrid ? 'روشن' : 'خاموش'})</span>
                          <span className="font-mono text-[9.5px] text-[#8a8e99]">G</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            useStudioStore.getState().showAllInScene();
                            setOpenMenu(null);
                          }}
                          className="flex h-6 w-full items-center justify-between px-2.5 text-right hover:bg-[#114c86] hover:text-white"
                        >
                          <span>نمایش همه قطعات مخفی</span>
                        </button>
                      </>
                    )}
                    {menuId === 'insert' && (
                      <>
                        {(
                          [
                            ['door_shaker', 'درب نئوکلاسیک شیکر'],
                            ['door_double_frame', 'درب دوقاب / شیشه‌خور'],
                            ['col_customer_6stave', 'ستون ۶ لته سفارشی کارفرما'],
                            ['col_rect_filleted_r100', 'ستون مستطیلی فیلت‌دار R100'],
                            ['hood_canopy_convex', 'هلال هود محدب'],
                            ['coffee_bar_project_classic', 'پروژه ترکیبی کافی‌بار'],
                            ['trim_crown_three_step', 'تاج سه‌پله (Linear Trim)'],
                          ] as const
                        ).map(([pid, pLabel]) => (
                          <button
                            key={pid}
                            type="button"
                            onClick={() => handleInsertMenuPreset(pid)}
                            className="flex h-6 w-full items-center justify-between px-2.5 text-right hover:bg-[#114c86] hover:text-white"
                          >
                            <span>{pLabel}</span>
                          </button>
                        ))}
                      </>
                    )}
                    {menuId === 'tools' && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            applyMirrorSplitMacro(useStudioStore.getState());
                            setOpenMenu(null);
                          }}
                          className="flex h-6 w-full items-center justify-between px-2.5 text-right hover:bg-[#114c86] hover:text-white"
                        >
                          <span>جفت‌لنگه قرینه با درز ۳mm</span>
                          <span className="font-mono text-[9.5px] text-[#8a8e99]">Alt+M</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            applyDrawerStackSplitterMacro(useStudioStore.getState(), 3);
                            setOpenMenu(null);
                          }}
                          className="flex h-6 w-full items-center justify-between px-2.5 text-right hover:bg-[#114c86] hover:text-white"
                        >
                          <span>تقسیم به ۳ پیشانی کشو</span>
                        </button>
                        <div className="my-1 h-px bg-[#3a3c43]" />
                        <button
                          type="button"
                          onClick={() => {
                            setInspectorOpen(true);
                            useStudioStore.getState().setActiveInspectorTab('volumes');
                            setOpenMenu(null);
                          }}
                          className="flex h-6 w-full items-center justify-between px-2.5 text-right hover:bg-[#114c86] hover:text-white"
                        >
                          <span>پنل حجم مثبت (+) و منفی (−)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShapeStudioOpen(true);
                            setOpenMenu(null);
                          }}
                          className="flex h-6 w-full items-center justify-between px-2.5 text-right hover:bg-[#114c86] hover:text-white"
                        >
                          <span>استودیو طراحی شکل و ترکیب حجمی</span>
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
          </nav>

          {(trimmedProjectTitle || trimmedCustomerName || onProjectTitleChange || isEditingTitle) && (
            <div
              data-testid="studio-project-customer-badge"
              title={projectCustomerTooltip}
              className="flex h-[22px] items-center gap-1 rounded-[2px] border border-[#444750] bg-[#1d1e21] px-1.5 text-[9.5px] text-[#b2b5bd]"
            >
              <span className="inline-flex items-center gap-1">
                <Folder className="h-3 w-3 shrink-0 text-[#8a8e99]" />
                <span className="sr-only">پروژه:</span>
                {isEditingTitle ? (
                  <span className="inline-flex items-center gap-1">
                    <input
                      data-testid="studio-header-title-input"
                      aria-label="ویرایش عنوان پروژه"
                      type="text"
                      autoFocus
                      value={titleDraft}
                      onChange={e => {
                        setTitleDraft(e.target.value);
                        if (titleError) setTitleError(null);
                      }}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitInlineTitle();
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          cancelInlineTitle();
                        }
                      }}
                      onBlur={commitInlineTitle}
                      className="h-5 w-36 rounded-[2px] border border-[#2f7fe0] bg-[#28292d] px-1.5 text-[10.5px] font-semibold text-white focus:outline-none"
                    />
                    <button
                      type="button"
                      aria-label="ثبت عنوان پروژه"
                      onMouseDown={e => {
                        e.preventDefault();
                        commitInlineTitle();
                      }}
                      className="rounded-[2px] bg-[#1f6fd0] p-0.5 text-white hover:bg-[#297ee6]"
                    >
                      <Check className="h-3 w-3" />
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    data-testid="studio-header-project-title"
                    onClick={() => {
                      setTitleDraft(trimmedProjectTitle || 'پروژه جدید');
                      setIsEditingTitle(true);
                    }}
                    title="کلیک برای ویرایش عنوان پروژه"
                    className="inline-flex max-w-[165px] items-center gap-1 truncate rounded-[2px] px-1 font-semibold text-[#e8e9ec] hover:bg-[#36383e] focus-visible:outline-2 focus-visible:outline-[#2f7fe0]"
                  >
                    <span className="truncate">{trimmedProjectTitle || 'پروژه جدید'}</span>
                    <Pencil className="h-2.5 w-2.5 shrink-0 text-[#7d818b]" />
                  </button>
                )}
              </span>
              {titleError && (
                <span data-testid="studio-header-title-error" className="text-[10px] text-[#dc5b5b]">
                  {titleError}
                </span>
              )}
              {(trimmedProjectTitle || isEditingTitle) && trimmedCustomerName && (
                <span className="text-[#4a4d55]">|</span>
              )}
              {trimmedCustomerName && (
                <span className="inline-flex items-center gap-1">
                  <User className="h-3 w-3 shrink-0 text-[#8a8e99]" />
                  <strong
                    data-testid="studio-header-customer-name"
                    className="max-w-[120px] truncate font-medium text-[#e8e9ec]"
                  >
                    {trimmedCustomerName}
                  </strong>
                </span>
              )}
            </div>
          )}

          <div
            role="group"
            aria-label="حالت چیدمان استودیو"
            className="inline-flex h-[22px] items-center overflow-hidden rounded-[2px] border border-[#4a4d55] bg-[#1d1e21]"
          >
            <PanelLeft className="mx-1 h-3 w-3 text-[#7d818b]" />
            {(Object.keys(LAYOUT_RATIOS) as StudioLayoutMode[]).map(mode => (
              <CadTip key={mode} label={`حالت چیدمان ${LAYOUT_RATIOS[mode].labelFa}`}>
                <button
                  type="button"
                  aria-pressed={layoutMode === mode}
                  data-testid={`layout-mode-${mode}`}
                  onClick={() => setLayoutMode(mode)}
                  className={`h-[22px] border-r border-[#2e3036] px-1.5 text-[9px] transition ${
                    layoutMode === mode
                      ? 'bg-[#114c86] font-semibold text-white'
                      : 'text-[#b2b5bd] hover:bg-[#36383e] hover:text-white'
                  }`}
                >
                  {LAYOUT_RATIOS[mode].labelFa}
                </button>
              </CadTip>
            ))}
          </div>

          <CadTip label={showGrid ? 'مخفی کردن گرید بوم' : 'نمایش گرید بوم'} shortcut="G">
            <button
              type="button"
              data-testid="toggle-cad-grid"
              aria-label="گرید بوم"
              aria-pressed={showGrid}
              onClick={() => toggleGrid()}
              className={`inline-flex h-[22px] w-[22px] items-center justify-center rounded-[2px] border ${
                showGrid ? CAD_THEME.toolBtnActive : CAD_THEME.pillIdle
              }`}
            >
              <Grid className="h-3 w-3" />
            </button>
          </CadTip>

          <CadTip label="دقت اسنپ به شبکه (Snap)">
            <label className="inline-flex h-[22px] items-center gap-1 rounded-[2px] border border-[#4a4d55] bg-[#1d1e21] px-1.5 text-[9.5px] text-[#b2b5bd]">
              <Magnet className="h-3 w-3 text-[#8a8e99]" />
              <select
                aria-label="دقت اسنپ"
                value={snapToMm}
                onChange={e => setSnapToMm(Number(e.target.value))}
                className="h-[20px] bg-transparent font-mono text-[9.5px] text-[#e8e9ec] focus:outline-none"
              >
                <option value={0.1} className="bg-[#242529]">0.1mm</option>
                <option value={1} className="bg-[#242529]">1mm</option>
                <option value={5} className="bg-[#242529]">5mm</option>
                <option value={10} className="bg-[#242529]">10mm</option>
              </select>
            </label>
          </CadTip>
        </div>

        {/* Center: Primary 2D / 3D / Split Viewport Switcher */}
        <div className="flex items-center gap-1">
          {canShow3D && (
            <div
              role="tablist"
              aria-label="تغییر نمای دو‌بعدی و سه‌بعدی"
              className="inline-flex h-[22px] items-center overflow-hidden rounded-[2px] border border-[#4a4d55] bg-[#1c1d20]"
            >
              <CadTip label="دونما هم‌زمان ۲بعدی و ۳بعدی" shortcut="1">
                <button
                  type="button"
                  role="tab"
                  data-testid="viewport-tab-split"
                  aria-label="دونما هم‌زمان 2D+3D"
                  aria-selected={activeViewport === 'SPLIT'}
                  onClick={() => setActiveViewport('SPLIT')}
                  className={`inline-flex h-[22px] items-center gap-1 border-l border-[#2e3036] px-1.5 text-[9.5px] font-medium transition ${
                    activeViewport === 'SPLIT'
                      ? 'bg-[#114c86] font-semibold text-white'
                      : 'text-[#b2b5bd] hover:bg-[#32343a] hover:text-white'
                  }`}
                >
                  <SplitSquareHorizontal className="h-3 w-3" />
                  <span>2D+3D</span>
                </button>
              </CadTip>
              <CadTip label="نمای دوبعدی فنی" shortcut="2">
                <button
                  type="button"
                  role="tab"
                  aria-label="نمای 2D"
                  aria-selected={activeViewport === '2D'}
                  onClick={() => setActiveViewport('2D')}
                  className={`h-[22px] border-l border-[#2e3036] px-1.5 text-[9.5px] font-medium transition ${
                    activeViewport === '2D'
                      ? 'bg-[#114c86] font-semibold text-white'
                      : 'text-[#b2b5bd] hover:bg-[#32343a] hover:text-white'
                  }`}
                >
                  2D
                </button>
              </CadTip>
              <CadTip label="نمای سه‌بعدی" shortcut="3">
                <button
                  type="button"
                  role="tab"
                  aria-label="نمای 3D"
                  aria-selected={activeViewport === '3D'}
                  onClick={() => setActiveViewport('3D')}
                  className={`inline-flex h-[22px] items-center gap-1 px-1.5 text-[9.5px] font-medium transition ${
                    activeViewport === '3D'
                      ? 'bg-[#114c86] font-semibold text-white'
                      : 'text-[#b2b5bd] hover:bg-[#32343a] hover:text-white'
                  }`}
                >
                  <Box className="h-3 w-3" />
                  <span>3D</span>
                </button>
              </CadTip>
            </div>
          )}
          <CadTip label="استودیو طراحی شکل و ترکیب حجمی (چندتبی با ۶۰ شکل)">
            <button
              type="button"
              data-testid="toggle-shape-studio-btn"
              aria-pressed={isShapeStudioOpen}
              onClick={() => toggleShapeStudio()}
              className={`inline-flex h-[22px] items-center gap-1 rounded-[2px] border px-1.5 text-[9.5px] font-medium transition ${
                isShapeStudioOpen ? CAD_THEME.toolBtnActive : CAD_THEME.pillIdle
              }`}
            >
              <Shapes className="h-3 w-3" />
              <span>استودیو شکل</span>
            </button>
          </CadTip>
        </div>

        {/* Left: Monochrome Icon-First QAT + Primary CTA */}
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1">
          {onOpenStartScreen && (
            <CadTip label="مدیریت پروژه‌ها">
              <button
                type="button"
                data-testid="studio-open-start-screen-btn"
                aria-label="مدیریت پروژه‌ها"
                onClick={onOpenStartScreen}
                className={`inline-flex h-[22px] w-[22px] items-center justify-center rounded-[2px] border ${CAD_THEME.pillIdle}`}
              >
                <Folder className="h-3 w-3" />
              </button>
            </CadTip>
          )}
          {onManualSave && (
            <CadTip label="ذخیره پروژه" shortcut="Ctrl+S">
              <button
                type="button"
                data-testid="studio-manual-save-btn"
                aria-label="ذخیره پروژه"
                onClick={onManualSave}
                className={`inline-flex h-[22px] w-[22px] items-center justify-center rounded-[2px] border ${CAD_THEME.pillIdle}`}
              >
                <Save className="h-3 w-3 text-[#b2b5bd]" />
              </button>
            </CadTip>
          )}
          {lastSavedAtIso && autosaveStatus !== 'error' && !saveErrorMessage && (
            <span data-testid="studio-last-saved-time" className="font-mono text-[9px] text-[#5bb872]">
              {new Date(lastSavedAtIso).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
          {onOpenAssignCustomer && (
            <CadTip label="نسبت دادن به مشتری">
              <button
                type="button"
                data-testid="studio-assign-customer-btn"
                aria-label="نسبت دادن به مشتری"
                onClick={onOpenAssignCustomer}
                className={`inline-flex h-[22px] w-[22px] items-center justify-center rounded-[2px] border ${CAD_THEME.pillIdle}`}
              >
                <UserPlus className="h-3 w-3 text-[#b2b5bd]" />
              </button>
            </CadTip>
          )}
          <CadTip label="تنظیمات مهندسی و کارگاه">
            <button
              type="button"
              data-testid="studio-settings-btn"
              aria-label="تنظیمات مهندسی و کارگاه"
              onClick={() => {
                if (onOpenWorkshopSettings) onOpenWorkshopSettings();
                else if (onOpenProjectSettings) onOpenProjectSettings();
                else {
                  setSettingsTab('project');
                  setSettingsOpen(true);
                }
              }}
              className={`inline-flex h-[22px] w-[22px] items-center justify-center rounded-[2px] border ${CAD_THEME.pillIdle}`}
            >
              <Settings className="h-3 w-3 text-[#b2b5bd]" />
            </button>
          </CadTip>

          <span className="h-3.5 w-px bg-[#3c3e45]" aria-hidden />

          <CadTip label={isRightDockOpen ? 'بستن نوار ابزار راست' : 'نمایش نوار ابزار راست'}>
            <button
              type="button"
              data-testid="toggle-right-dock-btn"
              aria-label={isRightDockOpen ? 'بستن نوار ابزار راست' : 'نمایش نوار ابزار راست'}
              aria-expanded={isRightDockOpen}
              onClick={() => setIsRightDockOpen(v => !v)}
              className={`inline-flex h-[22px] w-[22px] items-center justify-center rounded-[2px] border ${
                isRightDockOpen ? CAD_THEME.toolBtnActive : CAD_THEME.pillIdle
              }`}
            >
              <PanelRight className="h-3 w-3" />
            </button>
          </CadTip>
          <CadTip label={isInspectorOpen ? 'بستن پنل تکمیل خصایص' : 'تکمیل خصایص و هندسه'}>
            <button
              type="button"
              data-testid="toggle-inspector-btn"
              aria-label={isInspectorOpen ? 'بستن تکمیل خصایص' : 'تکمیل خصایص'}
              aria-expanded={isInspectorOpen}
              onClick={() => setInspectorOpen(!isInspectorOpen)}
              className={`inline-flex h-[22px] w-[22px] items-center justify-center rounded-[2px] border transition ${
                isInspectorOpen ? CAD_THEME.toolBtnActive : CAD_THEME.pillIdle
              }`}
            >
              <Sliders className="h-3 w-3" />
            </button>
          </CadTip>
          <CadTip label={isBottomDrawerOpen ? 'جمع‌کردن جدول قطعات' : 'نمایش جدول قطعات'}>
            <button
              type="button"
              aria-label={isBottomDrawerOpen ? 'جمع‌کردن جدول قطعات' : 'نمایش جدول قطعات'}
              onClick={() => setBottomDrawerOpen(!isBottomDrawerOpen)}
              className={`inline-flex h-[22px] w-[22px] items-center justify-center rounded-[2px] border ${
                isBottomDrawerOpen ? CAD_THEME.toolBtnActive : CAD_THEME.pillIdle
              }`}
            >
              <PanelBottom className="h-3 w-3" />
            </button>
          </CadTip>
          <CadTip label={isFullscreen ? 'خروج از تمام‌صفحه' : 'نمای تمام‌صفحه'} shortcut="Esc">
            <button
              type="button"
              aria-label={isFullscreen ? 'خروج از تمام‌صفحه' : 'تمام‌صفحه'}
              data-testid="fullscreen-toggle"
              onClick={handleToggleFullscreen}
              className={`inline-flex h-[22px] w-[22px] items-center justify-center rounded-[2px] border ${CAD_THEME.pillIdle}`}
            >
              {isFullscreen ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
            </button>
          </CadTip>

          {onOpenConvertOrder && (
            <>
              <span className="h-3.5 w-px bg-[#3c3e45]" aria-hidden />
              <CadTip label="تبدیل به سفارش تولید">
                <button
                  type="button"
                  data-testid="studio-convert-order-btn"
                  aria-label="تبدیل به سفارش"
                  onClick={onOpenConvertOrder}
                  className={`inline-flex h-[22px] items-center gap-1 rounded-[2px] border px-2 text-[9.5px] ${CAD_THEME.primaryCta}`}
                >
                  <ShoppingCart className="h-3 w-3" />
                  <span>سفارش</span>
                </button>
              </CadTip>
            </>
          )}
        </div>
      </div>

      {/* Top Bar 2: Photoshop-Style Contextual Project Defaults & Options Strip */}
      <ProjectDefaultsBar
        autosaveStatus={autosaveStatus}
        onOpenSettings={tab => {
          setSettingsTab(tab);
          setSettingsOpen(true);
        }}
      />

      {/* Unified Photoshop-Style Document Tab Strip (Main Project + Shape/Volumetric Tabs) */}
      <StudioDocumentTabBar projectTitle={trimmedProjectTitle || 'پروژه اصلی'} />

      {/* Network Save Error / Revision Conflict Banners */}
      {(saveErrorMessage || conflictMessage) && (
        <div className="space-y-1 border-b border-[#3a3d45] bg-[#1e1518] px-3 py-1.5 text-xs">
          {conflictMessage && (
            <div
              data-testid="studio-conflict-banner"
              className="flex flex-wrap items-center justify-between gap-2 text-amber-200"
            >
              <span className="inline-flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                {conflictMessage}
              </span>
              <div className="flex items-center gap-1.5">
                {onReloadConflict && (
                  <button
                    type="button"
                    data-testid="studio-conflict-reload-btn"
                    onClick={onReloadConflict}
                    className="rounded border border-amber-400/50 bg-amber-500/20 px-2 py-0.5 text-[11px] font-medium hover:bg-amber-500/30"
                  >
                    بارگذاری نسخه جدید
                  </button>
                )}
                {onOverwriteConflict && (
                  <button
                    type="button"
                    data-testid="studio-conflict-overwrite-btn"
                    onClick={onOverwriteConflict}
                    className="rounded border border-rose-400/50 bg-rose-500/20 px-2 py-0.5 text-[11px] font-medium hover:bg-rose-500/30"
                  >
                    ذخیره اجباری نسخه من
                  </button>
                )}
              </div>
            </div>
          )}
          {saveErrorMessage && (
            <div
              data-testid="studio-save-error-banner"
              className="flex flex-wrap items-center justify-between gap-2 text-rose-200"
            >
              <span className="inline-flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 text-rose-400" />
                {saveErrorMessage}
              </span>
              {onRetrySave && (
                <button
                  type="button"
                  data-testid="studio-retry-save-btn"
                  onClick={onRetrySave}
                  className="rounded border border-rose-400/50 bg-rose-500/20 px-2 py-0.5 text-[11px] font-medium hover:bg-rose-500/30"
                >
                  تلاش مجدد ذخیره
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Compact Context Breadcrumb & Neighbor Navigation Strip */}
      {activeRow && (
        <div
          data-testid="studio-breadcrumb-bar"
          className="flex min-h-[22px] flex-wrap items-center justify-between gap-2 border-b border-[#141517] bg-[#212226] px-2.5 py-0.5 text-[9.5px]"
        >
          <div className="flex flex-wrap items-center gap-1 text-[#9ca3af]">
            <span>{trimmedProjectTitle || 'پروژه جدید'}</span>
            <ChevronLeft className="h-2.5 w-2.5 text-[#5a5e69]" />
            <span className="font-semibold text-[#e8e9ec]">
              {activeRow.label || activeRow.studioRowId}
            </span>
            {activeFaceId && (
              <>
                <ChevronLeft className="h-2.5 w-2.5 text-[#5a5e69]" />
                <span className="rounded-[2px] border border-[#4a4d55] bg-[#1d1e21] px-1.5 py-px font-mono text-[9px] text-[#5ca7f8]">
                  {activeFaceId}
                </span>
              </>
            )}
          </div>
          {neighborChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[9px] text-[#7d818b]">اجزای مجاور:</span>
              {neighborChips.slice(0, 8).map(chip => {
                const isSelected = activeFaceId === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    data-testid={`neighbor-chip-${chip.id}`}
                    onClick={() => setActiveFace(chip.id)}
                    className={`rounded-[2px] border px-1.5 py-px text-[9px] transition ${
                      isSelected ? CAD_THEME.pillActive : CAD_THEME.pillIdle
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Main 3-Column AutoCAD / Photoshop Workspace (or Multi-Tab Shape Studio) */}
      {isShapeStudioOpen ? (
        <div className="flex min-h-0 w-full min-w-0 max-w-full flex-1 overflow-hidden">
          <ShapeStudioWorkspace
            embedded
            onInsertRow={row => {
              useStudioStore.getState().addRow(row);
              setShapeStudioOpen(false);
            }}
            onClose={() => setShapeStudioOpen(false)}
          />
        </div>
      ) : (
      <div className="flex min-h-0 w-full min-w-0 max-w-full flex-1 overflow-hidden">
        {/* RIGHT DOCK: Vertical Compact CAD Tool Strip */}
        {isRightDockOpen && <StudioToolDockRight />}

        {/* CENTER WORKSPACE: Hero Preview Canvas + Resizable Collapsible Bottom Parts Sheet */}
        <div
          ref={centerWorkspaceRef}
          className="flex min-w-0 max-w-full flex-1 flex-col overflow-hidden bg-[#18191c]"
        >
          <div className="relative flex min-h-0 min-w-0 max-w-full flex-1 flex-col overflow-hidden">
            <div
              data-testid="visual-panel-wrapper"
              data-target-size={ratio.visualPct}
              className="min-h-0 min-w-0 max-w-full flex-1 overflow-auto p-1"
            >
              {activeStageNode}
            </div>
            <StudioPairRelationPanel />
          </div>

          {isBottomDrawerOpen ? (
            /* HORIZONTAL RESIZE BAR: Drag up/down to grow/shrink bottom table + 1-click size controls */
            <div className="flex h-[18px] shrink-0 select-none items-center justify-between border-t border-[#141517] bg-[#242529] px-1.5">
              <div
                role="separator"
                aria-orientation="horizontal"
                aria-label="تغییر ارتفاع پنل پایین"
                aria-valuenow={bottomDrawerHeightPx ?? BOTTOM_DRAWER_DEFAULT_HEIGHT_PX}
                aria-valuemin={BOTTOM_DRAWER_MIN_HEIGHT_PX}
                aria-valuemax={BOTTOM_DRAWER_MAX_HEIGHT_FALLBACK_PX}
                data-testid="bottom-drawer-resize-handle"
                onMouseDown={handleBottomDrawerResizeMouseDown}
                onTouchStart={handleBottomDrawerResizeTouchStart}
                onDoubleClick={handleBottomDrawerResetHeight}
                title="برای بالا/پایین بردن و تغییر اندازه منوی پایین، بکشید (دابل‌کلیک: اندازه پیش‌فرض)"
                className={`flex h-full flex-1 cursor-row-resize items-center justify-center transition-colors ${
                  isResizingBottomDrawer ? 'bg-[#2f7fe0]/30' : 'hover:bg-[#2f7fe0]/15'
                }`}
              >
                <span
                  className={`h-[3px] w-14 rounded-full transition-colors ${
                    isResizingBottomDrawer ? 'bg-[#5ca7f8]' : 'bg-[#52555f]'
                  }`}
                />
              </div>

              <div className="flex shrink-0 items-center gap-0.5 pr-1">
                <CadTip label="بزرگ‌تر کردن پنل پایین" side="top">
                  <button
                    type="button"
                    data-testid="bottom-drawer-grow-btn"
                    aria-label="بزرگ‌تر کردن پنل پایین"
                    onClick={() => handleBottomDrawerStepResize(BOTTOM_DRAWER_STEP_PX)}
                    className="inline-flex h-4 w-4 items-center justify-center rounded-[2px] text-[#9fa5b0] hover:bg-[#36383e] hover:text-white"
                  >
                    <ChevronUp className="h-3 w-3" />
                  </button>
                </CadTip>
                <CadTip label="کوچک‌تر کردن پنل پایین" side="top">
                  <button
                    type="button"
                    data-testid="bottom-drawer-shrink-btn"
                    aria-label="کوچک‌تر کردن پنل پایین"
                    onClick={() => handleBottomDrawerStepResize(-BOTTOM_DRAWER_STEP_PX)}
                    className="inline-flex h-4 w-4 items-center justify-center rounded-[2px] text-[#9fa5b0] hover:bg-[#36383e] hover:text-white"
                  >
                    <ChevronDown className="h-3 w-3" />
                  </button>
                </CadTip>
                <CadTip
                  label={isBottomDrawerMaximized ? 'بازگشت به اندازه قبلی' : 'بزرگ‌نمایی کامل منوی پایین'}
                  side="top"
                >
                  <button
                    type="button"
                    data-testid="bottom-drawer-maximize-btn"
                    aria-label={isBottomDrawerMaximized ? 'بازگرداندن اندازه پنل پایین' : 'بزرگ‌نمایی کامل پنل پایین'}
                    onClick={handleBottomDrawerToggleMaximize}
                    className="inline-flex h-4 w-4 items-center justify-center rounded-[2px] text-[#9fa5b0] hover:bg-[#36383e] hover:text-white"
                  >
                    {isBottomDrawerMaximized ? (
                      <Minimize2 className="h-2.5 w-2.5" />
                    ) : (
                      <Maximize2 className="h-2.5 w-2.5" />
                    )}
                  </button>
                </CadTip>
                <CadTip label="جمع‌کردن پنل پایین" side="top">
                  <button
                    type="button"
                    data-testid="bottom-drawer-collapse-btn"
                    aria-label="جمع‌کردن پنل پایین"
                    onClick={() => setBottomDrawerOpen(false)}
                    className="inline-flex h-4 w-4 items-center justify-center rounded-[2px] text-[#9fa5b0] hover:bg-[#36383e] hover:text-white"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </CadTip>
              </div>
            </div>
          ) : (
            /* COLLAPSED PULL-UP HANDLE: Click or drag upward to pull the bottom menu back up */
            <div
              data-testid="bottom-drawer-pullup-handle"
              role="button"
              tabIndex={0}
              aria-label="بالا کشیدن منوی پایین"
              title="کلیک کنید یا به سمت بالا بکشید تا منوی پایین باز شود"
              onClick={() => setBottomDrawerOpen(true)}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setBottomDrawerOpen(true);
                }
              }}
              onMouseDown={e => {
                if (e.button !== 0) return;
                const startY = e.clientY;
                const onFirstMove = (mv: MouseEvent) => {
                  if (startY - mv.clientY > 6) {
                    window.removeEventListener('mousemove', onFirstMove);
                    window.removeEventListener('mouseup', onCancel);
                    startBottomDrawerResize(startY, true);
                  }
                };
                const onCancel = () => {
                  window.removeEventListener('mousemove', onFirstMove);
                  window.removeEventListener('mouseup', onCancel);
                };
                window.addEventListener('mousemove', onFirstMove);
                window.addEventListener('mouseup', onCancel);
              }}
              className="flex h-4 shrink-0 cursor-row-resize select-none items-center justify-center gap-1.5 border-t border-[#141517] bg-[#242529] text-[9.5px] text-[#8d939e] hover:bg-[#303237] hover:text-[#e1e3e8]"
            >
              <ChevronUp className="h-3 w-3" />
              <span>بالا کشیدن جدول قطعات و BOM</span>
            </div>
          )}

          <div
            ref={bottomDrawerRef}
            data-testid="grid-panel-wrapper"
            data-target-size={ratio.gridPct}
            style={
              isBottomDrawerOpen && bottomDrawerHeightPx !== null
                ? { height: `${bottomDrawerHeightPx}px` }
                : undefined
            }
            className={
              isBottomDrawerOpen
                ? `${bottomDrawerHeightPx === null ? ratio.drawerHeightClass : ''} min-w-0 max-w-full shrink-0 overflow-hidden border-t border-[#141517]`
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
              className={`flex w-1 shrink-0 cursor-col-resize items-center justify-center border-r border-[#141517] transition-colors ${
                isResizingInspector
                  ? 'bg-[#2f7fe0]'
                  : 'bg-[#212226] hover:bg-[#2f7fe0]/70'
              }`}
            >
              <span className="h-8 w-0.5 rounded-full bg-[#52555f]" />
            </div>

            {/* LEFT DOCK: Resizable Context-Aware Engineering Properties Inspector (Default-Closed Progressive Disclosure) */}
            <div
              data-testid="inspector-dock"
              style={{ width: `${effectiveInspectorWidthPx}px` }}
              className="min-w-0 max-w-[calc(100%-56px)] shrink-0 overflow-hidden bg-[#28292d]"
            >
              <div className="flex h-full min-h-0 flex-col">
                {isOutlinerOpen ? (
                  <>
                    <div
                      data-testid="outliner-dock-section"
                      style={{ height: `${outlinerHeightPx}px` }}
                      className="min-h-0 shrink-0 overflow-hidden"
                    >
                      <StudioOutliner />
                    </div>
                    <div className="flex shrink-0 items-center border-y border-[#141517] bg-[#212226]">
                      <div
                        role="separator"
                        aria-orientation="horizontal"
                        aria-label="تغییر ارتفاع درخت ساختار پروژه"
                        aria-valuenow={outlinerHeightPx}
                        aria-valuemin={OUTLINER_MIN_HEIGHT_PX}
                        aria-valuemax={OUTLINER_MAX_HEIGHT_PX}
                        data-testid="outliner-resize-handle"
                        onMouseDown={handleOutlinerResizeMouseDown}
                        onDoubleClick={() => setOutlinerHeightPx(OUTLINER_DEFAULT_HEIGHT_PX)}
                        title="برای تغییر اندازه درخت و خصایص بکشید (دابل‌کلیک: اندازه پیش‌فرض)"
                        className="flex h-2 flex-1 cursor-row-resize items-center justify-center hover:bg-[#2f7fe0]/40"
                      >
                        <span className="h-0.5 w-10 rounded-full bg-[#52555f]" />
                      </div>
                      <button
                        type="button"
                        data-testid="outliner-collapse-btn"
                        onClick={() => setIsOutlinerOpen(false)}
                        className="px-2 text-[9.5px] text-[#8a8e99] hover:text-white"
                      >
                        جمع کردن درخت
                      </button>
                    </div>
                  </>
                ) : (
                  <button
                    type="button"
                    data-testid="outliner-expand-btn"
                    onClick={() => setIsOutlinerOpen(true)}
                    className="flex shrink-0 items-center justify-between border-b border-[#141517] bg-[#212226] px-2.5 py-1 text-[10.5px] font-medium text-[#b2b5bd] hover:text-white"
                  >
                    <span>ساختار پروژه</span>
                    <span className="text-[9.5px] text-[#7d818b]">نمایش درخت</span>
                  </button>
                )}
                <div className="min-h-0 flex-1 overflow-hidden">{activeInspectorNode}</div>
              </div>
            </div>
          </>
        )}
      </div>
      )}

      {/* Bottom AutoCAD Status & Command Strip */}
      <StudioBottomBar
        onEnterNesting={onEnterNesting}
        onOpenConvertOrder={onOpenConvertOrder}
        projectTitle={projectTitle}
        customerName={customerName}
        orderCode={orderId}
      />

      {/* Custom App Right-Click Context Menu */}
      <StudioContextMenu
        target={contextMenuTarget}
        onClose={() => setContextMenuTarget(null)}
        onToggleFullscreen={handleToggleFullscreen}
        has3DViewer={canShow3D}
      />

      {settingsOpen && (
        <WorkshopSettingsDrawer
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
          initialTab={settingsTab}
        />
      )}
    </div>
  );
}
