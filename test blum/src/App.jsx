import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Minimize2 } from 'lucide-react';
import { useDoorStore } from './store/useDoorStore';
import { TopNavbar } from './components/TopNavbar';
import { DoorControls } from './components/DoorControls';
import { CabinetControls } from './components/CabinetControls';
import { OrderListPanel } from './components/OrderListPanel';
import { RoomInspector, WallLayoutToolbar } from './components/WallLayoutToolbar';
import { SimpleKitchenSidebar } from './components/SimpleKitchenSidebar';
import { StudioContextMenu } from './components/StudioContextMenu';
import { CabinetToolsDrawer } from './components/CabinetToolsDrawer';
import { UnitPopupEditorModal } from './components/UnitPopupEditorModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { hydrateEmbeddedOffcuts } from './utils/offcutInventory';
import {
  STUDIO_SNAPSHOT_STORE_KEYS,
  buildKardoStep2Payload,
  clearInMemoryBridgeAuth,
  createKardoWizardBridgeClient,
  extractStudioSnapshotRestore,
  mapIncomingKardoPartsToStudioParts,
  normalizeHardwareScope,
  parseEmbedParams,
} from './utils/kardoWizardBridge';
import { resolveDesignCategoryId } from './utils/designCatalogEngine';
import { registerCustomPatterns } from './utils/doorPatterns';

import {
  StudioDesignSwitcher,
} from './design-variants/StudioDesignSwitcher';
import {
  StudioVariantBottomDock,
} from './design-variants/StudioVariantBottomDock';
import {
  applyDesignVariantTokens,
  parseInitialDesignVariant,
} from './design-variants/studioVariants';

// کداسپلیتینگ (Lazy Loading) ماژول‌های سنگین سه‌بعدی، نستینگ و مدال‌ها
const Viewport3D = lazy(() =>
  import('./components/Viewport3D').then((m) => ({ default: m.Viewport3D }))
);
const KitchenPlan2D = lazy(() =>
  import('./components/KitchenPlan2D').then((m) => ({ default: m.KitchenPlan2D }))
);
const KitchenWallLayout3D = lazy(() =>
  import('./components/KitchenWallLayout3D').then((m) => ({ default: m.KitchenWallLayout3D }))
);
const NestingPanel = lazy(() =>
  import('./components/NestingPanel').then((m) => ({ default: m.NestingPanel }))
);
const QuickEntryGrid = lazy(() =>
  import('./components/QuickEntryGrid').then((m) => ({ default: m.QuickEntryGrid }))
);
const WorkshopTariffsPanel = lazy(() =>
  import('./components/WorkshopTariffsPanel').then((m) => ({ default: m.WorkshopTariffsPanel }))
);
const InvoiceModal = lazy(() =>
  import('./components/InvoiceModal').then((m) => ({ default: m.InvoiceModal }))
);
const CatalogPanel = lazy(() =>
  import('./components/CatalogPanel').then((m) => ({ default: m.CatalogPanel }))
);
const ProductionBoard = lazy(() =>
  import('./components/ProductionBoard').then((m) => ({ default: m.ProductionBoard }))
);
const ImportPanel = lazy(() =>
  import('./components/ImportPanel').then((m) => ({ default: m.ImportPanel }))
);
const PartCardModal = lazy(() =>
  import('./components/PartCardModal').then((m) => ({ default: m.PartCardModal }))
);
const UnitTemplatePanel = lazy(() =>
  import('./components/UnitTemplatePanel').then((m) => ({ default: m.UnitTemplatePanel }))
);
const KardoBridgePanel = lazy(() =>
  import('./components/KardoBridgePanel').then((m) => ({ default: m.KardoBridgePanel }))
);
const KardoSyncModal = lazy(() =>
  import('./components/KardoSyncModal').then((m) => ({ default: m.KardoSyncModal }))
);
const DxfBlueprintViewer = lazy(() =>
  import('./components/DxfBlueprintViewer').then((m) => ({ default: m.DxfBlueprintViewer }))
);
const Model3DViewer = lazy(() =>
  import('./components/Model3DViewer').then((m) => ({ default: m.Model3DViewer }))
);
const DesignLibraryModal = lazy(() =>
  import('./components/DesignLibraryModal').then((m) => ({ default: m.DesignLibraryModal }))
);
const DesignValidationPanel = lazy(() =>
  import('./components/DesignValidationPanel').then((m) => ({ default: m.DesignValidationPanel }))
);
const OnboardingModal = lazy(() =>
  import('./components/OnboardingModal').then((m) => ({ default: m.OnboardingModal }))
);
const PhotoToUnitModal = lazy(() =>
  import('./components/PhotoToUnitModal').then((m) => ({ default: m.PhotoToUnitModal }))
);

function SectionFallback({ label = 'در حال بارگذاری...' }) {
  return (
    <div
      style={{
        flex: 1,
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--t-bg-deep)',
        color: 'var(--t-text-mute)',
        fontSize: 13,
        direction: 'rtl',
      }}
    >
      {label}
    </div>
  );
}

export default function App() {
  const embedInfo = useMemo(() => parseEmbedParams(), []);
  const {
    mode,
    activeTab,
    orderList,
    roomConfig,
    projectMeta,
    shopCurrency,
    theme,
    setParam,
    setProjectMeta,
    setShopCurrency,
    setQuickEntryParts,
    addQuickEntryPartsToOrder,
    wallUnits,
    selectedWallUnitId,
    wallOpenAngle,
    activeUnitEditScope,
    setHardwareScope,
    setActiveUnitEditScope,
    updateWallUnit,
    duplicateWallUnit,
    removeWallUnit,
    deleteWallUnit,
    registerWallUnitToOrder,
    syncKitchenToOrder,
    setEditingOrderItemId,
    importedBlueprint,
  } = useDoorStore();
  const handleDeleteWallUnit = removeWallUnit || deleteWallUnit;

  const [isInvoiceOpen, setIsInvoiceOpen] = useState(false);
  const [isCatalogOpen, setIsCatalogOpen] = useState(false);
  const [isProductionOpen, setIsProductionOpen] = useState(false);
  const [isUnitTemplatesOpen, setIsUnitTemplatesOpen] = useState(false);
  const [isKardoBridgeOpen, setIsKardoBridgeOpen] = useState(false);
  const [isKardoSyncOpen, setIsKardoSyncOpen] = useState(false);
  const [isBlueprintOpen, setIsBlueprintOpen] = useState(false);
  const [isValidationOpen, setIsValidationOpen] = useState(false);
  const [isCabinetToolsOpen, setIsCabinetToolsOpen] = useState(false);
  const [popupEditorUnitId, setPopupEditorUnitId] = useState(null);
  const [contextMenu, setContextMenu] = useState(null);
  const [studioFullscreen, setStudioFullscreen] = useState(false);
  const [designVariant, setDesignVariant] = useState(() => parseInitialDesignVariant());
  useEffect(() => {
    applyDesignVariantTokens(designVariant, theme);
  }, [designVariant, theme]);
  const [inspectorWidth, setInspectorWidth] = useState(() => {
    try {
      const saved = Number(localStorage.getItem('kardo_inspector_width_px'));
      return Number.isFinite(saved) && saved >= 260 && saved <= 560 ? saved : 320;
    } catch {
      return 320;
    }
  });
  const [resizingInspector, setResizingInspector] = useState(false);
  const resizeStartRef = useRef({ x: 0, w: 320 });
  const [isPhotoModalOpen, setIsPhotoModalOpen] = useState(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(() => {
    if (embedInfo.isEmbedded) return false;
    try {
      return !localStorage.getItem('kardo_onboarding_seen');
    } catch { return false; }
  });
  const [designLibraryCategory, setDesignLibraryCategory] = useState(() =>
    embedInfo.openLibrary ? resolveDesignCategoryId(embedInfo.category || 'full_kitchen') : null
  );

  const [wallViewMode, setWallViewMode] = useState('2d'); // '2d' | '3d'
  const [inspectorOpen, setInspectorOpen] = useState(() => typeof window === 'undefined' || !window.matchMedia?.('(max-width: 700px)').matches);
  const [inspectorSection, setInspectorSection] = useState('selection');
  const [planInspector, setPlanInspector] = useState(null);
  const cadDraftMode = useDoorStore((state) => state.cadDraftMode);
  const inspect = (section, reveal = true) => {
    setInspectorSection(section);
    if (reveal) setInspectorOpen(true);
  };
  const [isOrderDrawerOpen, setIsOrderDrawerOpen] = useState(false);
  const [cadViewPreset, setCadViewPreset] = useState('iso');
  const [wireframeMode, setWireframeMode] = useState(false);
  const [showDimensions, setShowDimensions] = useState(true);
  const [isMobileViewport, setIsMobileViewport] = useState(() => {
    try {
      return (
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(max-width: 768px)').matches
      );
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia('(max-width: 768px)');
    const onChange = (e) => setIsMobileViewport(Boolean(e.matches));
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  const bridgeRef = useRef(null);
  const suppressNextSyncRef = useRef(false);
  const isHydratingStudioRef = useRef(false);
  const syncTimerRef = useRef(null);
  const hasHydratedInitRef = useRef(false);
  const lastInitKeyRef = useRef('');
  const uiStateRef = useRef({});

  const selectedWallUnit = wallUnits.find((u) => u.id === selectedWallUnitId) || null;

  // اعمال hardwareScope از پارامتر URL (مثلاً ?hardwareScope=NONE) در بارگذاری اولیه
  useEffect(() => {
    if (!embedInfo.hardwareScope) return;
    if (typeof setHardwareScope === 'function') {
      setHardwareScope(embedInfo.hardwareScope);
    } else {
      setParam('hardwareScope', embedInfo.hardwareScope);
    }
  }, [embedInfo.hardwareScope, setHardwareScope, setParam]);

  const applyWizardContext = useCallback(
    (payload, isInit = false) => {
      if (!payload || typeof payload !== 'object') return;
      const materials = payload.materials && typeof payload.materials === 'object' ? payload.materials : {};
      const metaPatch = {};
      if (payload.customer && typeof payload.customer === 'object') {
        if (payload.customer.id !== undefined) metaPatch.customerId = payload.customer.id || '';
        if (payload.customer.name !== undefined) metaPatch.customerName = payload.customer.name || '';
        if (payload.customer.phone !== undefined) metaPatch.customerPhone = payload.customer.phone || '';
        if (payload.customer.city !== undefined) metaPatch.customerCity = payload.customer.city || '';
      }
      if (payload.projectTitle !== undefined) metaPatch.projectTitle = payload.projectTitle || '';
      if (payload.orderId !== undefined) metaPatch.orderId = payload.orderId || '';
      if (payload.orderCode !== undefined) metaPatch.orderCode = payload.orderCode || '';
      if (materials.bodyMaterial !== undefined) metaPatch.bodyMaterial = materials.bodyMaterial || '';
      if (materials.doorMaterial !== undefined) metaPatch.doorMaterial = materials.doorMaterial || '';
      if (materials.edgePvc !== undefined) metaPatch.edgePvc = materials.edgePvc || '';
      if (Object.keys(metaPatch).length > 0) {
        setProjectMeta(metaPatch);
      }
      if (payload.currency) {
        setShopCurrency({
          ...(payload.currency.storedUnit ? { storedUnit: payload.currency.storedUnit } : {}),
          ...(payload.currency.panelUnit ? { panelUnit: payload.currency.panelUnit } : {}),
        });
      }
      const nextHwScope = normalizeHardwareScope(payload.hardwareScope);
      if (nextHwScope) {
        const st = useDoorStore.getState();
        if (typeof st.setHardwareScope === 'function') {
          st.setHardwareScope(nextHwScope);
        } else {
          useDoorStore.setState({ hardwareScope: nextHwScope });
        }
      }
      if (payload.sawState && typeof payload.sawState === 'object') {
        useDoorStore.setState({ sawState: { ...payload.sawState } });
      }
      if (Array.isArray(payload.offcuts)) {
        try {
          hydrateEmbeddedOffcuts(payload.offcuts, useDoorStore.getState().catalogs?.materials);
        } catch {
          // ignore storage errors
        }
      }

      const initKey = `${embedInfo.channel}::${payload.orderId || payload.orderCode || ''}::${payload.restoreToken ?? ''}`;
      if (isInit && (!hasHydratedInitRef.current || lastInitKeyRef.current !== initKey)) {
        hasHydratedInitRef.current = true;
        lastInitKeyRef.current = initKey;
        suppressNextSyncRef.current = true;
        isHydratingStudioRef.current = true;

        if (syncTimerRef.current) {
          clearTimeout(syncTimerRef.current);
          syncTimerRef.current = null;
        }

        const restored = payload.studioSnapshot
          ? extractStudioSnapshotRestore(payload.studioSnapshot)
          : { ok: false, storePatch: {}, uiPatch: {} };

        if (restored.ok) {
          const { storePatch, uiPatch } = restored;
          if (Array.isArray(storePatch.customPatterns)) {
            try {
              registerCustomPatterns(storePatch.customPatterns);
            } catch {
              // ignore malformed custom pattern
            }
          }
          useDoorStore.setState({
            ...storePatch,
            studioHistoryPast: [],
            studioHistoryFuture: [],
          });
          if (uiPatch.wallViewMode === '2d' || uiPatch.wallViewMode === '3d') {
            setWallViewMode(uiPatch.wallViewMode);
          }
          if (typeof uiPatch.inspectorSection === 'string' && uiPatch.inspectorSection) {
            setInspectorSection(uiPatch.inspectorSection);
          }
          if (uiPatch.popupEditorUnitId !== undefined) {
            setPopupEditorUnitId(uiPatch.popupEditorUnitId ?? null);
          }
          if (typeof uiPatch.wireframeMode === 'boolean') {
            setWireframeMode(uiPatch.wireframeMode);
          }
          if (typeof uiPatch.showDimensions === 'boolean') {
            setShowDimensions(uiPatch.showDimensions);
          }
          if (uiPatch.designLibraryCategory !== undefined) {
            setDesignLibraryCategory(uiPatch.designLibraryCategory ?? null);
          }
          if (typeof uiPatch.isUnitTemplatesOpen === 'boolean') {
            setIsUnitTemplatesOpen(uiPatch.isUnitTemplatesOpen);
          }
          if (typeof uiPatch.isCabinetToolsOpen === 'boolean') {
            setIsCabinetToolsOpen(uiPatch.isCabinetToolsOpen);
          }
        } else {
          // پاک‌سازی کامل دادهٔ سفارش قبلی در حالت تعبیه‌شده پیش از بارگذاری قطعات جدید
          useDoorStore.setState({
            orderList: [],
            wallUnits: [],
            selectedWallUnitId: null,
            quickEntryParts: [],
            nestingResult: null,
            cutPartsStatus: {},
            stationPartsStatus: {},
            partWorkflows: {},
            cadEntities: [],
            activeUnitEditScope: null,
            editingOrderItemId: null,
            activeTab: 'wall_layout',
            mode: 'cabinet',
          });

          const incomingParts = Array.isArray(payload.initialParts) && payload.initialParts.length > 0
            ? payload.initialParts
            : Array.isArray(payload.initialCustomUnits) && payload.initialCustomUnits.length > 0
              ? payload.initialCustomUnits
              : [];
          if (incomingParts.length > 0) {
            const mapped = mapIncomingKardoPartsToStudioParts(incomingParts, materials);
            setQuickEntryParts(mapped);
            addQuickEntryPartsToOrder(mapped);
          }
          if (payload.openLibrary) {
            setDesignLibraryCategory(resolveDesignCategoryId(payload.initialCategory || 'full_kitchen'));
          }
        }

        setTimeout(() => {
          isHydratingStudioRef.current = false;
        }, 0);
      } else if (payload.openLibrary) {
        setDesignLibraryCategory(resolveDesignCategoryId(payload.initialCategory || 'full_kitchen'));
      }
    },
    [embedInfo.channel, setProjectMeta, setShopCurrency, setQuickEntryParts, addQuickEntryPartsToOrder],
  );

  const applyWizardContextRef = useRef(applyWizardContext);
  useEffect(() => {
    applyWizardContextRef.current = applyWizardContext;
  }, [applyWizardContext]);

  // اتصال پل ارتباطی ویزارد کاردو در حالت iframe تعبیه‌شده
  useEffect(() => {
    if (!embedInfo.isEmbedded || !embedInfo.channel) return undefined;
    hasHydratedInitRef.current = false;
    lastInitKeyRef.current = '';
    const client = createKardoWizardBridgeClient({
      channel: embedInfo.channel,
      onInit: (payload) => applyWizardContextRef.current(payload, true),
      onContextUpdate: (payload) => applyWizardContextRef.current(payload, false),
      onFullscreenChange: (payload) => setStudioFullscreen(Boolean(payload?.fullscreen)),
    });
    bridgeRef.current = client;
    client.sendReady({ ready: true });

    return () => {
      client.destroy();
      bridgeRef.current = null;
      hasHydratedInitRef.current = false;
      lastInitKeyRef.current = '';
      clearInMemoryBridgeAuth();
    };
  }, [embedInfo.isEmbedded, embedInfo.channel]);

  const scheduleStudioSync = useCallback(() => {
    if (!embedInfo.isEmbedded || !bridgeRef.current || !hasHydratedInitRef.current) return;
    if (isHydratingStudioRef.current) return;
    if (suppressNextSyncRef.current) {
      suppressNextSyncRef.current = false;
      return;
    }
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    syncTimerRef.current = setTimeout(() => {
      syncTimerRef.current = null;
      if (!hasHydratedInitRef.current || isHydratingStudioRef.current) return;
      try {
        const state = useDoorStore.getState();
        const payload = buildKardoStep2Payload(state, { uiState: uiStateRef.current });
        bridgeRef.current?.sendSync(payload);
      } catch (err) {
        bridgeRef.current?.sendError(err);
      }
    }, 150);
  }, [embedInfo.isEmbedded]);

  // ارسال همگام‌سازی زنده (debounced) تمام تغییرات استور و وضعیت انتخاب به والد کاردو
  useEffect(() => {
    if (!embedInfo.isEmbedded) return undefined;
    const unsubscribe = useDoorStore.subscribe((next, prev) => {
      if (!hasHydratedInitRef.current || isHydratingStudioRef.current) return;
      const changed = STUDIO_SNAPSHOT_STORE_KEYS.some((key) => next[key] !== prev[key]);
      if (changed) {
        scheduleStudioSync();
      }
    });
    return () => {
      unsubscribe();
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
    };
  }, [embedInfo.isEmbedded, scheduleStudioSync]);

  // همگام‌سازی تغییرات وضعیت UI استودیو (نمای ۲D/۳D، تب بازرس، پاپ‌آپ ویرایشگر یونیت و...)
  useEffect(() => {
    uiStateRef.current = {
      wallViewMode,
      inspectorSection,
      popupEditorUnitId,
      wireframeMode,
      showDimensions,
      designLibraryCategory,
      isUnitTemplatesOpen,
      isCabinetToolsOpen,
    };
    if (!embedInfo.isEmbedded || !hasHydratedInitRef.current || isHydratingStudioRef.current) return;
    scheduleStudioSync();
  }, [
    embedInfo.isEmbedded,
    scheduleStudioSync,
    wallViewMode,
    inspectorSection,
    popupEditorUnitId,
    wireframeMode,
    showDimensions,
    designLibraryCategory,
    isUnitTemplatesOpen,
    isCabinetToolsOpen,
  ]);

  // ارسال فوری تغییرات در لحظه بسته‌شدن/رفرش صفحه
  useEffect(() => {
    if (!embedInfo.isEmbedded || typeof window === 'undefined') return undefined;
    const flushPendingSync = () => {
      if (!hasHydratedInitRef.current || isHydratingStudioRef.current || !bridgeRef.current) return;
      if (!syncTimerRef.current) return;
      clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
      try {
        const state = useDoorStore.getState();
        const payload = buildKardoStep2Payload(state, { uiState: uiStateRef.current });
        bridgeRef.current.sendSync(payload);
      } catch {
        // ignore unload sync errors
      }
    };
    window.addEventListener('pagehide', flushPendingSync);
    window.addEventListener('beforeunload', flushPendingSync);
    return () => {
      window.removeEventListener('pagehide', flushPendingSync);
      window.removeEventListener('beforeunload', flushPendingSync);
    };
  }, [embedInfo.isEmbedded]);

  const handleToggleFullscreenMessage = useCallback(
    (nextFullscreen) => {
      setStudioFullscreen(Boolean(nextFullscreen));
      if (bridgeRef.current?.sendToggleFullscreen) {
        bridgeRef.current.sendToggleFullscreen({ fullscreen: Boolean(nextFullscreen) });
      } else if (typeof window !== 'undefined' && window.parent && window.parent !== window) {
        try {
          window.parent.postMessage(
            {
              type: 'KARDO_STEP2_TOGGLE_FULLSCREEN',
              channel: embedInfo.channel || undefined,
              payload: { fullscreen: Boolean(nextFullscreen) },
            },
            '*',
          );
        } catch {
          // ignore cross-origin errors
        }
      }
    },
    [embedInfo.channel],
  );

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const onDocFs = () => {
      if (document.fullscreenElement) setStudioFullscreen(true);
      else if (!embedInfo.isEmbedded) setStudioFullscreen(false);
    };
    document.addEventListener('fullscreenchange', onDocFs);
    return () => document.removeEventListener('fullscreenchange', onDocFs);
  }, [embedInfo.isEmbedded]);

  const updateInspectorWidth = useCallback((nextPx) => {
    const clamped = Math.max(260, Math.min(560, Math.round(nextPx)));
    setInspectorWidth(clamped);
    try {
      localStorage.setItem('kardo_inspector_width_px', String(clamped));
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleCommitToWizard = useCallback(() => {
    if (!bridgeRef.current) return;
    try {
      const state = useDoorStore.getState();
      const payload = buildKardoStep2Payload(state, { uiState: uiStateRef.current });
      bridgeRef.current.sendCommit(payload);
    } catch (err) {
      bridgeRef.current.sendError(err);
    }
  }, []);

  // میانبرهای ساده کیبورد (تکثیر، حذف، لغو انتخاب)
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.defaultPrevented || e.target?.isContentEditable) return;
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyD') {
        if (activeTab === 'wall_layout' && selectedWallUnitId) {
          e.preventDefault();
          duplicateWallUnit(selectedWallUnitId);
        }
      } else if (e.key === 'Delete' && activeTab === 'wall_layout' && selectedWallUnitId) {
        e.preventDefault();
        handleDeleteWallUnit?.(selectedWallUnitId);
      } else if (e.key === 'Escape') {
        if (popupEditorUnitId) {
          setPopupEditorUnitId(null);
        } else if (isCabinetToolsOpen) {
          setIsCabinetToolsOpen(false);
        } else if (studioFullscreen) {
          handleToggleFullscreenMessage(false);
          if (typeof document !== 'undefined' && document.fullscreenElement) {
            document.exitFullscreen?.().catch?.(() => {});
          }
        } else if (activeTab === 'wall_layout') {
          setParam('selectedWallUnitId', null);
          setActiveUnitEditScope?.(null);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, selectedWallUnitId, duplicateWallUnit, handleDeleteWallUnit, setParam, setActiveUnitEditScope, popupEditorUnitId, isCabinetToolsOpen, studioFullscreen, handleToggleFullscreenMessage]);

  return (
    <div
      className="studio-app"
      data-fullscreen={studioFullscreen ? 'true' : 'false'}
      data-design-variant={designVariant}
      onContextMenu={(e) => {
        e.preventDefault();
        setContextMenu({
          x: e.clientX,
          y: e.clientY,
          targetType: selectedWallUnitId ? 'unit' : 'canvas',
          targetId: selectedWallUnitId || null,
          data: selectedWallUnit || { wallSide: 'back' },
        });
      }}
    >
      <StudioDesignSwitcher variant={designVariant} onChange={setDesignVariant} />
      {/* نوار بالای ساده */}
      <TopNavbar
        embedded={embedInfo.isEmbedded}
        isFullscreen={studioFullscreen}
        onCommitToWizard={handleCommitToWizard}
        onToggleFullscreen={handleToggleFullscreenMessage}
        onOpenPhotoAnalyzer={() => setIsPhotoModalOpen(true)}
        onOpenDesignLibrary={() => setDesignLibraryCategory('full_kitchen')}
        onOpenInvoice={() => setIsInvoiceOpen(true)}
        onOpenCatalog={() => setIsCatalogOpen(true)}
        onOpenProduction={() => setIsProductionOpen(true)}
        onOpenKardoBridge={() => setIsKardoBridgeOpen(true)}
      />

      {/* بدنه اصلی */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', minHeight: 0 }}>
        {activeTab === 'wall_layout' ? (
          <div className="studio-wall-shell" style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden', minHeight: 0 }}>
            <WallLayoutToolbar
              inspectorSection={inspectorSection}
              inspectorOpen={inspectorOpen}
              onToggleInspector={() => setInspectorOpen((value) => !value)}
              onInspect={inspect}
              wallUnits={wallUnits}
              orderCount={orderList.length}
              isOrderOpen={isOrderDrawerOpen}
              onToggleOrderDrawer={() => setIsOrderDrawerOpen((v) => !v)}
              onSyncKitchenToOrder={syncKitchenToOrder}
              wallViewMode={wallViewMode}
              onWallViewModeChange={setWallViewMode}
              wallOpenAngle={wallOpenAngle}
              onToggleOpenDoors={() => setParam('wallOpenAngle', wallOpenAngle > 0 ? 0 : 75)}
              importedBlueprint={importedBlueprint}
              onOpenImportedBlueprint={() => setIsBlueprintOpen(true)}
              onOpenValidation={() => setIsValidationOpen(true)}
              onOpenCabinetTools={() => setIsCabinetToolsOpen(true)}
            />

            <div className="studio-workarea" dir="rtl">
              {/* سایدبار واحد سمت راست: قابل تغییر اندازه (۲۶۰ تا ۵۶۰px) + تب‌های یکپارچه یونیت / اتاق / سطوح */}
              <div
                className="studio-inspector"
                hidden={!inspectorOpen}
                aria-label="مشخصات طراحی"
                style={{ '--inspector-width': `${inspectorWidth}px` }}
              >
                <div className="studio-inspector-heading">
                  <strong>{inspectorSection === 'room' ? 'اتاق و تأسیسات' : inspectorSection === 'surface' ? 'سطوح و متریال' : wallViewMode === '2d' && cadDraftMode ? 'مشخصات ترسیم' : selectedWallUnit ? 'مشخصات یونیت' : 'کتابخانهٔ یونیت'}</strong>
                  {[
                    { w: 280, label: 'باریک' },
                    { w: 360, label: 'متوسط' },
                    { w: 480, label: 'پهن' },
                  ].map((preset) => (
                    <button
                      key={preset.w}
                      type="button"
                      aria-pressed={Math.abs(inspectorWidth - preset.w) <= 20}
                      title={`عرض ${preset.label} (${preset.w}px)`}
                      onClick={() => updateInspectorWidth(preset.w)}
                    >
                      {preset.label}
                    </button>
                  ))}
                  <button type="button" title="بستن مشخصات" aria-label="بستن مشخصات" onClick={() => setInspectorOpen(false)}>×</button>
                </div>
                <div className="studio-inspector-tabs" role="tablist" aria-label="بخش‌های پنل مشخصات">
                  {[
                    { id: 'selection', label: 'یونیت و درب' },
                    { id: 'room', label: 'اتاق و تأسیسات' },
                    { id: 'surface', label: 'سطوح' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={inspectorSection === tab.id}
                      onClick={() => inspect(tab.id, true)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                {inspectorSection !== 'selection' && <RoomInspector section={inspectorSection} />}
                <div ref={setPlanInspector} hidden={inspectorSection !== 'selection'} />
                {inspectorSection === 'selection' && (wallViewMode !== '2d' || !cadDraftMode) && (selectedWallUnit && activeUnitEditScope === 'door' ? (
                <DoorControls />
              ) : (
                <SimpleKitchenSidebar
                  unit={selectedWallUnit}
                  onClearSelection={() => {
                    setParam('selectedWallUnitId', null);
                    setActiveUnitEditScope?.(null);
                  }}
                  onUpdateUnit={updateWallUnit}
                  onDuplicateUnit={duplicateWallUnit}
                  onDeleteUnit={handleDeleteWallUnit}
                  onRegisterUnit={registerWallUnitToOrder}
                  onOpenUnitPopup={(id) => {
                    const targetId = id || selectedWallUnit?.id;
                    if (targetId) {
                      setParam('selectedWallUnitId', targetId);
                      setPopupEditorUnitId(targetId);
                    }
                  }}
                  onOpenTemplatesModal={() => {
                    setEditingOrderItemId(null);
                    setIsUnitTemplatesOpen(true);
                  }}
                  onOpenDesignLibrary={(cat) => setDesignLibraryCategory(cat || 'base_kitchen')}
                />
              ))}
              </div>
              {inspectorOpen && (
                <div
                  className="studio-inspector-resizer"
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="تغییر عرض پنل مشخصات"
                  data-dragging={resizingInspector ? 'true' : 'false'}
                  title="برای تغییر عرض منو به چپ یا راست بکشید"
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture?.(e.pointerId);
                    resizeStartRef.current = { x: e.clientX, w: inspectorWidth };
                    setResizingInspector(true);
                  }}
                  onPointerMove={(e) => {
                    if (!resizingInspector) return;
                    const delta = resizeStartRef.current.x - e.clientX;
                    updateInspectorWidth(resizeStartRef.current.w + delta);
                  }}
                  onPointerUp={() => setResizingInspector(false)}
                  onPointerCancel={() => setResizingInspector(false)}
                />
              )}

              {/* بوم اصلی طراحی: پلان ۲D سبک یا پیش‌نمایش ۳D */}
              <div style={{ flex: 1, position: 'relative', minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
                {wallViewMode === '2d' ? (
                  <ErrorBoundary title="خطا در نمایش پلان ۲D">
                    <Suspense fallback={<SectionFallback label="در حال آماده‌سازی پلان ۲D..." />}>
                      <KitchenPlan2D
                        inspectorHost={planInspector}
                        onInspectSelection={() => inspect('selection')}
                        wallUnits={wallUnits}
                        selectedUnitId={selectedWallUnitId}
                        onSelectUnit={(id) => {
                          setParam('selectedWallUnitId', id);
                          if (id) inspect('selection');
                          if (!id) setActiveUnitEditScope?.(null);
                        }}
                        onOpenUnitPopup={(id) => {
                          if (id) {
                            setParam('selectedWallUnitId', id);
                            setPopupEditorUnitId(id);
                          }
                        }}
                        onUpdateUnit={updateWallUnit}
                        onOpenContextMenu={setContextMenu}
                      />
                    </Suspense>
                  </ErrorBoundary>
                ) : (
                  <ErrorBoundary title="خطا در نمای سه‌بعدی آشپزخانه">
                    <Suspense fallback={<SectionFallback label="در حال آماده‌سازی نمای ۳D..." />}>
                      <KitchenWallLayout3D
                        wallUnits={wallUnits}
                        selectedUnitId={selectedWallUnitId}
                        onSelectUnit={(id) => {
                          setParam('selectedWallUnitId', id);
                          if (id) inspect('selection');
                          if (!id) setActiveUnitEditScope?.(null);
                        }}
                        onOpenUnitPopup={(id) => {
                          if (id) {
                            setParam('selectedWallUnitId', id);
                            setPopupEditorUnitId(id);
                          }
                        }}
                        onOpenContextMenu={setContextMenu}
                        openAngle={wallOpenAngle}
                        viewPreset={cadViewPreset}
                        onViewPresetChange={setCadViewPreset}
                        wireframeMode={wireframeMode}
                        onToggleWireframe={() => setWireframeMode((v) => !v)}
                        showDimensions={showDimensions}
                        onToggleDimensions={() => setShowDimensions((v) => !v)}
                      />
                    </Suspense>
                  </ErrorBoundary>
                )}
              </div>

              {/* کشوی اختیاری سبد سفارش پروژه (فقط وقتی کاربر باز کند) */}
              {isOrderDrawerOpen && (
                <OrderListPanel
                  onOpenInvoice={() => setIsInvoiceOpen(true)}
                  onOpenKardoSync={() => setIsKardoSyncOpen(true)}
                  onOpenProduction={() => setIsProductionOpen(true)}
                  onJumpToNesting={() => {
                    setParam('nestingSource', 'all');
                    setParam('activeTab', 'nesting');
                  }}
                  onEditOrderItem={(item) => {
                    setEditingOrderItemId(item.id);
                    setIsUnitTemplatesOpen(true);
                  }}
                />
              )}
            </div>
            <StudioVariantBottomDock
              variant={designVariant}
              wallUnits={wallUnits}
              roomConfig={roomConfig}
              orderList={orderList}
              selectedWallUnit={selectedWallUnit}
              isOrderDrawerOpen={isOrderDrawerOpen}
              embedded={embedInfo.isEmbedded}
              onOpenValidation={() => setIsValidationOpen(true)}
              onToggleOrderDrawer={() => setIsOrderDrawerOpen((v) => !v)}
              onSyncKitchenToOrder={syncKitchenToOrder}
              onCommitToWizard={handleCommitToWizard}
            />
          </div>
        ) : activeTab === 'import' ? (
          <div style={{ flex: 1, overflow: 'hidden' }}>
            <ErrorBoundary title="خطا در ابزار ورود نقشه">
              <Suspense fallback={<SectionFallback label="در حال بارگذاری ابزار ورود نقشه DXF و اکسل..." />}>
                <ImportPanel
                  embedded
                  onOpenPhotoAnalyzer={() => setIsPhotoModalOpen(true)}
                  onAfterImport={() => {
                    setParam('nestingSource', 'all');
                    setIsProductionOpen(true);
                  }}
                  onJumpToKitchen={() => {
                    setWallViewMode('3d');
                    setParam('activeTab', 'wall_layout');
                  }}
                />
              </Suspense>
            </ErrorBoundary>
          </div>
        ) : activeTab === 'tariffs' ? (
          <div style={{ flex: 1, overflow: 'hidden' }}>
            <ErrorBoundary title="خطا در تعرفه‌های کارگاه">
              <Suspense fallback={<SectionFallback label="در حال بارگذاری تعرفه‌های کارگاه..." />}>
                <WorkshopTariffsPanel onClose={() => setParam('activeTab', 'wall_layout')} />
              </Suspense>
            </ErrorBoundary>
          </div>
        ) : activeTab === 'quick_entry' ? (
          <div style={{ flex: 1, overflowY: 'auto', background: 'var(--t-bg-deep)', padding: 24, direction: 'rtl' }}>
            <div style={{ maxWidth: 1280, margin: '0 auto' }}>
              <ErrorBoundary title="خطا در جدول ورود سریع">
                <Suspense fallback={<SectionFallback label="در حال بارگذاری جدول ورود سریع..." />}>
                  <QuickEntryGrid
                    onDirectNesting={(parts) => {
                      setQuickEntryParts(parts);
                      setParam('nestingSource', 'quick');
                      setParam('activeTab', 'nesting');
                    }}
                    onSubmitParts={(parts) => {
                      setQuickEntryParts(parts);
                      addQuickEntryPartsToOrder(parts);
                    }}
                  />
                </Suspense>
              </ErrorBoundary>
            </div>
          </div>
        ) : activeTab === 'nesting' ? (
          <div style={{ flex: 1, overflow: 'hidden' }}>
            <ErrorBoundary title="خطا در بهینه‌ساز برش (Nesting)">
              <Suspense fallback={<SectionFallback label="در حال بارگذاری بهینه‌ساز برش (Nesting)..." />}>
                <NestingPanel />
              </Suspense>
            </ErrorBoundary>
          </div>
        ) : (
          /* تب ۲: طراحی یونیت تک یا درب CNC با سوییچ ساده در بالا */
          <div style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
            <div style={singleModeBar} dir="rtl">
              <div style={singleModeSwitch}>
                <button
                  type="button"
                  onClick={() => setParam('mode', 'cabinet')}
                  style={{
                    ...singleModeBtn,
                    background: mode === 'cabinet' ? 'var(--t-accent)' : 'transparent',
                    color: mode === 'cabinet' ? '#fff' : 'var(--t-text-mute)',
                  }}
                >
                  طراحی یونیت تک ۳D
                </button>
                <button
                  type="button"
                  onClick={() => setParam('mode', 'door')}
                  style={{
                    ...singleModeBtn,
                    background: mode === 'door' ? 'var(--t-accent)' : 'transparent',
                    color: mode === 'door' ? '#fff' : 'var(--t-text-mute)',
                  }}
                >
                  طراحی درب CNC و ابزار
                </button>
              </div>

              <button
                type="button"
                onClick={() => setIsOrderDrawerOpen((v) => !v)}
                style={{
                  ...singleModeBtn,
                  border: `1px solid ${isOrderDrawerOpen ? 'var(--t-accent)' : 'var(--t-border-strong)'}`,
                  background: isOrderDrawerOpen ? 'var(--t-accent)' : 'var(--t-bg-panel)',
                  color: isOrderDrawerOpen ? '#fff' : 'var(--t-text)',
                }}
              >
                سبد پروژه ({orderList.length})
              </button>
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: isMobileViewport ? 'column' : 'row',
                flex: 1,
                overflow: isMobileViewport ? 'auto' : 'hidden',
                position: 'relative',
                direction: 'rtl',
              }}
            >
              {mode === 'door' ? <DoorControls /> : <CabinetControls />}

              <div
                style={
                  isMobileViewport
                    ? {
                        width: '100%',
                        height: 260,
                        minHeight: 240,
                        flexShrink: 0,
                        order: -1,
                        position: 'relative',
                      }
                    : { flex: 1, minWidth: 0, height: '100%', position: 'relative' }
                }
              >
                <ErrorBoundary title="خطا در موتور سه‌بعدی 3D">
                  <Suspense fallback={<SectionFallback label="در حال بارگذاری موتور سه‌بعدی 3D..." />}>
                    <Viewport3D />
                  </Suspense>
                </ErrorBoundary>
              </div>

              {isOrderDrawerOpen && (
                <OrderListPanel
                  embedded={isMobileViewport}
                  onOpenInvoice={() => setIsInvoiceOpen(true)}
                  onOpenKardoSync={() => setIsKardoSyncOpen(true)}
                  onOpenProduction={() => setIsProductionOpen(true)}
                  onJumpToNesting={() => {
                    setParam('nestingSource', 'all');
                    setParam('activeTab', 'nesting');
                  }}
                  onEditOrderItem={(item) => {
                    setEditingOrderItemId(item.id);
                    setIsUnitTemplatesOpen(true);
                  }}
                />
              )}
            </div>
          </div>
        )}
      </div>

      {/* مدال‌های کمکی */}
      <ErrorBoundary title="خطا در پنجرهٔ کمکی">
        <Suspense fallback={null}>
          {isInvoiceOpen && (
            <InvoiceModal
              onClose={() => setIsInvoiceOpen(false)}
              customerName={projectMeta?.customerName || undefined}
              customerPhone={projectMeta?.customerPhone || undefined}
              customerCity={projectMeta?.customerCity || undefined}
              projectTitle={projectMeta?.projectTitle || undefined}
              currencyUnit={shopCurrency?.panelUnit || shopCurrency?.storedUnit}
              onOpenTariffs={() => {
                setIsInvoiceOpen(false);
                setParam('activeTab', 'tariffs');
              }}
            />
          )}
          {isCatalogOpen && <CatalogPanel onClose={() => setIsCatalogOpen(false)} />}
          {isProductionOpen && (
            <ProductionBoard
              onClose={() => setIsProductionOpen(false)}
              onJumpToNesting={() => {
                setIsProductionOpen(false);
                setParam('nestingSource', 'all');
                setParam('activeTab', 'nesting');
              }}
              onOpenKardoSync={() => {
                setIsProductionOpen(false);
                setIsKardoSyncOpen(true);
              }}
            />
          )}
          {isUnitTemplatesOpen && (
            <UnitTemplatePanel
              onClose={() => {
                setEditingOrderItemId(null);
                setIsUnitTemplatesOpen(false);
              }}
            />
          )}
          {isKardoBridgeOpen && <KardoBridgePanel onClose={() => setIsKardoBridgeOpen(false)} />}
          {isKardoSyncOpen && <KardoSyncModal onClose={() => setIsKardoSyncOpen(false)} />}
          {isValidationOpen && (
            <ErrorBoundary
              title="خطا در پنل بازرسی طراحی"
              onReset={() => setIsValidationOpen(false)}
            >
              <DesignValidationPanel
                open
                onClose={() => setIsValidationOpen(false)}
                onSelectUnit={(unitId) => setParam('selectedWallUnitId', unitId)}
              />
            </ErrorBoundary>
          )}
          {isOnboardingOpen && (
            <OnboardingModal
              open
              onClose={() => setIsOnboardingOpen(false)}
            />
          )}
          {designLibraryCategory && (
            <DesignLibraryModal
              initialCategory={designLibraryCategory}
              onClose={() => setDesignLibraryCategory(null)}
            />
          )}
          {isPhotoModalOpen && (
            <PhotoToUnitModal
              onClose={() => setIsPhotoModalOpen(false)}
              onCreatedUnit={() => {
                setWallViewMode('3d');
                setIsOrderDrawerOpen(true);
              }}
            />
          )}
          {isBlueprintOpen && importedBlueprint && (
            <div
              onClick={() => setIsBlueprintOpen(false)}
              style={{
                position: 'fixed',
                inset: 0,
                background: 'rgba(2,6,23,0.78)',
                zIndex: 1100,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                direction: 'rtl',
              }}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                style={{
                  width: 'min(1080px, 94vw)',
                  background: 'var(--t-bg-modal)',
                  border: '1px solid var(--t-border-strong)',
                  borderRadius: 14,
                  paddingBottom: 16,
                  boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '12px 18px',
                    borderBottom: '1px solid var(--t-border)',
                  }}
                >
                  <strong style={{ fontSize: 14, color: 'var(--t-text)' }}>
                    پیش‌نمایش کامل نقشه واردشده: {importedBlueprint.fileName}
                  </strong>
                  <button
                    type="button"
                    onClick={() => setIsBlueprintOpen(false)}
                    style={{
                      background: 'var(--t-bg-panel)',
                      border: '1px solid var(--t-border)',
                      color: 'var(--t-text)',
                      borderRadius: 6,
                      padding: '4px 10px',
                      cursor: 'pointer',
                      fontSize: 12,
                    }}
                  >
                    بستن
                  </button>
                </div>
                {importedBlueprint.mode === '3d' && importedBlueprint.result?.boxes3d?.length > 0 ? (
                  <div style={{ padding: '12px 18px 0' }}>
                    <Model3DViewer
                      parts={importedBlueprint.result?.parts || []}
                      boxes3d={importedBlueprint.result?.boxes3d || []}
                      height={500}
                    />
                  </div>
                ) : (
                  <DxfBlueprintViewer
                    rawDrawing={importedBlueprint.result?.rawDrawing}
                    parts={importedBlueprint.result?.parts || []}
                    assemblies={importedBlueprint.result?.detectedAssemblies || []}
                    height={520}
                  />
                )}
              </div>
            </div>
          )}
          <PartCardModal />
        </Suspense>
      </ErrorBoundary>

      <CabinetToolsDrawer
        open={isCabinetToolsOpen}
        onClose={() => setIsCabinetToolsOpen(false)}
      />

      <UnitPopupEditorModal
        unitId={popupEditorUnitId}
        onClose={() => setPopupEditorUnitId(null)}
      />

      <StudioContextMenu
        menu={contextMenu}
        onClose={() => setContextMenu(null)}
        onOpenUnitPopup={(unitId) => {
          if (unitId) {
            setParam('selectedWallUnitId', unitId);
            setPopupEditorUnitId(unitId);
          }
        }}
        onInspectUnit={(unitId) => {
          if (unitId) setParam('selectedWallUnitId', unitId);
          setActiveUnitEditScope?.('unit');
          inspect('selection', true);
        }}
        onInspectDoor={(unitId) => {
          if (unitId) setParam('selectedWallUnitId', unitId);
          setActiveUnitEditScope?.('door');
          inspect('selection', true);
        }}
        onInspectRoom={() => inspect('room', true)}
        onOpenTools={() => setIsCabinetToolsOpen(true)}
        onOpenValidation={() => setIsValidationOpen(true)}
      />

      {studioFullscreen && !embedInfo.isEmbedded && (
        <button
          type="button"
          className="studio-fs-exit-fab"
          onClick={() => {
            handleToggleFullscreenMessage(false);
            if (typeof document !== 'undefined' && document.fullscreenElement) {
              document.exitFullscreen?.().catch?.(() => {});
            }
          }}
          title="خروج از حالت تمام‌صفحه (Escape)"
          aria-label="خروج از تمام‌صفحه"
        >
          <Minimize2 size={13} />
          <span>خروج از تمام‌صفحه (Esc)</span>
        </button>
      )}
    </div>
  );
}

const singleModeBar = {
  minHeight: 40,
  padding: '6px 14px',
  background: 'var(--t-bg-app)',
  borderBottom: '1px solid var(--t-border)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  flexWrap: 'wrap',
  gap: 8,
};

const singleModeSwitch = {
  display: 'flex',
  flexWrap: 'wrap',
  background: 'var(--t-bg-panel)',
  border: '1px solid var(--t-border-strong)',
  borderRadius: 7,
  padding: 2,
  gap: 2,
};

const singleModeBtn = {
  padding: '4px 12px',
  borderRadius: 5,
  border: 'none',
  fontSize: 11.5,
  fontWeight: 700,
  cursor: 'pointer',
};
