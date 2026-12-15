import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Sparkles,
  Search,
  PlusCircle,
  Trash2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FolderCog,
  Pencil,
  RotateCcw,
  SlidersHorizontal,
  ArrowRight,
  Save,
  Layers,
  Wrench,
  Check,
} from 'lucide-react';
import { useDoorStore } from '../store/useDoorStore';
import { NumericInput } from './NumericInput';
import {
  ARCHITECTURAL_PALETTES,
  BACK_TYPE_OPTIONS,
  BASE_MODE_OPTIONS,
  COFFEE_STYLE_OPTIONS,
  DOOR_STYLE_META,
  FINISH_PROCESS_OPTIONS,
  HANDLE_STYLE_OPTIONS,
  MAT_VARIANT_META,
  OVERLAY_MODE_OPTIONS,
  buildDesignProductionStages,
  getCategoryArchetypes,
  resolveDesignCategoryId,
  summarizeDesignProduction,
} from '../utils/designCatalogEngine';
import { DesignRealThumb } from './DesignRealThumb';
import {
  getUnitsOnDisallowedWalls,
  reconcileWallUnitsForShape,
} from '../utils/kitchenLayoutEngine';

const PAGE_SIZE = 24;

const UTILITY_PRESETS = [
  { kind: 'gas_pipe', label: '+ لوله گاز', defaultSpec: { orient: 'vertical', offsetFromLeftMm: 90, offsetFromBottomMm: 0, sizeMm: 45, depthMm: 55 } },
  { kind: 'water_pipe', label: '+ لوله آب', defaultSpec: { orient: 'vertical', offsetFromLeftMm: 380, offsetFromBottomMm: 0, sizeMm: 60, depthMm: 70 } },
  { kind: 'pillar', label: '+ ستون', defaultSpec: { orient: 'vertical', offsetFromLeftMm: 0, offsetFromBottomMm: 0, sizeMm: 150, depthMm: 180 } },
  { kind: 'outlet', label: '+ پریز برق', defaultSpec: { orient: 'vertical', offsetFromLeftMm: 420, offsetFromBottomMm: 1050, sizeMm: 80, depthMm: 80 } },
];

const CARCASS_OPTIONS = [
  { id: 'white_16', label: 'ام‌دی‌اف سفید ۱۶mm' },
  { id: 'pvc_16', label: 'ورق تمام PVC ضدآب ۱۶mm' },
  { id: 'oak_18', label: 'روکش بلوط ۱۸mm' },
  { id: 'walnut_18', label: 'روکش گردو ۱۸mm' },
];

/**
 * پنجره یکپارچه «طرح‌های آماده»
 *  - ۵۰۰ طرح واقعی و متمایز در هر دسته‌بندی (با امکان افزودن دسته/طرح جدید و حذف)
 *  - تامبنیل واقعی از مشخصات پروژه (DesignRealThumb)
 *  - پنل «شخصی‌سازی و مراحل تولید» با ویرایش کامل ابعاد/متریال/تأسیسات و نمایش زنده تمام مراحل تولید
 */
export function DesignLibraryModal({ onClose, initialCategory = 'coffee_bar' }) {
  const {
    wallUnits,
    selectedWallUnitId,
    catalogs,
    hardwareScope,
    designCategories,
    readyDesigns,
    ensureCategoryDesignsLoaded,
    addUnitToCurrentKitchen,
    addDesignCategory,
    renameDesignCategory,
    deleteDesignCategory,
    saveCurrentAsDesign,
    updateReadyDesign,
    deleteReadyDesign,
    resetReadyDesigns,
    applyCatalogDesign,
  } = useDoorStore();
  const hideHardware = hardwareScope === 'NONE';
  const hasExistingKitchen = Array.isArray(wallUnits) && wallUnits.length > 0;

  const categories = useMemo(
    () => (Array.isArray(designCategories) && designCategories.length ? designCategories : []),
    [designCategories]
  );

  const [requestedCategory, setRequestedCategory] = useState(() => resolveDesignCategoryId(initialCategory));
  const activeCategory = useMemo(() => {
    const resolved = resolveDesignCategoryId(requestedCategory);
    if (categories.some((c) => c.id === resolved)) return resolved;
    return categories[0]?.id || 'full_kitchen';
  }, [categories, requestedCategory]);

  // بارگذاری تنبل (Lazy Load) طرح‌های دسته فعال بلافاصله پس از تغییر دسته
  useEffect(() => {
    ensureCategoryDesignsLoaded?.(activeCategory);
  }, [activeCategory, ensureCategoryDesignsLoaded]);

  // بستن مدال کتابخانه با کلید Escape (NOTE-10)
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const [searchText, setSearchText] = useState('');
  const [archetypeFilter, setArchetypeFilter] = useState('all');
  const [finishFilter, setFinishFilter] = useState('all');
  const [paletteFilter, setPaletteFilter] = useState('all');
  const [baseFilter, setBaseFilter] = useState('all');
  const [backFilter, setBackFilter] = useState('all');
  const [page, setPage] = useState(1);

  const [saveOpen, setSaveOpen] = useState(false);
  const [saveTitle, setSaveTitle] = useState('');
  const [saveScope, setSaveScope] = useState('unit');
  const [saveCatId, setSaveCatId] = useState(initialCategory);
  const [flashMsg, setFlashMsg] = useState('');

  // همگام‌سازی فوری تغییر دسته‌بندی از والد (مثلاً KARDO_STEP2_CONTEXT_UPDATE) هنگام باز بودن مدال
  const [prevInitialCategory, setPrevInitialCategory] = useState(initialCategory);
  if (initialCategory !== prevInitialCategory) {
    setPrevInitialCategory(initialCategory);
    if (initialCategory) {
      const resolved = resolveDesignCategoryId(initialCategory);
      setRequestedCategory(resolved);
      setSaveCatId(resolved);
      setArchetypeFilter('all');
      setPage(1);
    }
  }

  const [manageCatsOpen, setManageCatsOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [editingCatId, setEditingCatId] = useState(null);
  const [editingCatName, setEditingCatName] = useState('');

  // وضعیت پنجره شخصی‌سازی و مشاهده تمام مراحل تولید یک طرح
  const [inspectedId, setInspectedId] = useState(null);
  const [draft, setDraft] = useState(null);
  const [stageTab, setStageTab] = useState('stages'); // 'stages' | 'parts' | 'hardware'

  const showFlash = (msg) => {
    setFlashMsg(msg);
    setTimeout(() => setFlashMsg(''), 2600);
  };

  const countByCat = useMemo(() => {
    const map = new Map();
    (readyDesigns || []).forEach((d) => {
      map.set(d.categoryId, (map.get(d.categoryId) || 0) + 1);
    });
    return map;
  }, [readyDesigns]);

  const allCategoryDesigns = useMemo(
    () => (readyDesigns || []).filter((d) => d.categoryId === activeCategory),
    [readyDesigns, activeCategory]
  );

  const categoryArchetypes = useMemo(
    () => getCategoryArchetypes(activeCategory),
    [activeCategory]
  );

  const archetypeCounts = useMemo(() => {
    const map = new Map();
    allCategoryDesigns.forEach((d) => {
      const aid = d.archetypeId || d.unitSpec?.archetypeId;
      if (aid) map.set(aid, (map.get(aid) || 0) + 1);
    });
    return map;
  }, [allCategoryDesigns]);

  const selectedPaletteObj = useMemo(
    () => ARCHITECTURAL_PALETTES.find((p) => p.id === paletteFilter) || null,
    [paletteFilter]
  );

  const hasActiveFilters = Boolean(
    searchText.trim() ||
      archetypeFilter !== 'all' ||
      finishFilter !== 'all' ||
      paletteFilter !== 'all' ||
      baseFilter !== 'all' ||
      backFilter !== 'all'
  );

  const filteredDesigns = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return allCategoryDesigns.filter((d) => {
      if (archetypeFilter !== 'all') {
        const aid = d.archetypeId || d.unitSpec?.archetypeId;
        if (aid !== archetypeFilter) return false;
      }
      if (finishFilter !== 'all') {
        const fid = d.finishId || d.unitSpec?.finishId || d.units?.[0]?.finishId;
        if (fid !== finishFilter) return false;
      }
      if (paletteFilter !== 'all') {
        const pid = d.paletteId || d.unitSpec?.paletteId || d.units?.[0]?.paletteId;
        if (pid !== paletteFilter) return false;
      }
      if (baseFilter !== 'all' && d.baseMode !== baseFilter) return false;
      if (backFilter !== 'all' && d.backType !== backFilter) return false;
      if (!q) return true;
      return (
        (d.title || '').toLowerCase().includes(q) ||
        (d.subtitle || d.skinLabel || '').toLowerCase().includes(q) ||
        (d.archetypeLabel || '').toLowerCase().includes(q) ||
        (d.paletteLabel || '').toLowerCase().includes(q) ||
        (Array.isArray(d.tags) ? d.tags.join(' ').toLowerCase().includes(q) : false) ||
        (d.code || '').toLowerCase().includes(q) ||
        (d.productionShort || '').toLowerCase().includes(q)
      );
    });
  }, [allCategoryDesigns, archetypeFilter, finishFilter, paletteFilter, baseFilter, backFilter, searchText]);

  const totalPages = Math.max(1, Math.ceil(filteredDesigns.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visibleItems = filteredDesigns.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const baseLabelMap = useMemo(() => new Map(BASE_MODE_OPTIONS.map((o) => [o.id, o.short])), []);
  const backLabelMap = useMemo(() => new Map(BACK_TYPE_OPTIONS.map((o) => [o.id, o.short])), []);

  const selectedUnit = wallUnits.find((u) => u.id === selectedWallUnitId) || wallUnits[0];
  const effectiveSaveCatId = categories.some((c) => c.id === saveCatId) ? saveCatId : activeCategory;

  const inspectedBase = useMemo(
    () => (inspectedId ? (readyDesigns || []).find((d) => d.id === inspectedId) || null : null),
    [inspectedId, readyDesigns]
  );

  // طرح زنده برای پیش‌نمایش و محاسبه مراحل تولید حین ویرایش
  const liveDraftDesign = useMemo(() => {
    if (!inspectedBase) return null;
    if (!draft) return inspectedBase;
    const isKitchen = inspectedBase.scope === 'kitchen';
    const visualHexPatch = {
      paletteId: draft.paletteId || inspectedBase.paletteId,
      paletteLabel: draft.paletteLabel || inspectedBase.paletteLabel,
      doorColorHex: draft.doorColorHex || inspectedBase.doorColorHex,
      accentColorHex: draft.accentColorHex || inspectedBase.accentColorHex,
      carcassColorHex: draft.carcassColorHex || inspectedBase.carcassColorHex,
      countertopColorHex: draft.countertopColorHex || inspectedBase.countertopColorHex,
      archetypeId: inspectedBase.archetypeId,
      archetypeLabel: inspectedBase.archetypeLabel,
      visualTraits: inspectedBase.visualTraits || inspectedBase.unitSpec?.visualTraits,
    };
    if (isKitchen) {
      const nextShape = draft.shape || inspectedBase.roomConfig?.shape || 'straight';
      const mappedUnits = (inspectedBase.units || []).map((u) => ({
        ...u,
        ...visualHexPatch,
        doorMaterialId: draft.doorMaterialId || u.doorMaterialId,
        carcassMaterialId: draft.carcassMaterialId || u.carcassMaterialId,
        doorStyle: draft.doorStyle || u.doorStyle,
        overlayMode: draft.overlayMode || u.overlayMode || 'full_overlay',
        finishId: draft.finishId || u.finishId || 'finish_melamine',
        requiresVeneerPress: (draft.finishId || u.finishId) === 'finish_veneer_press',
        baseMode: u.category === 'wall' ? 'floating' : (draft.baseMode || u.baseMode),
        backType: draft.backType || u.backType,
        handleStyle: draft.handleStyle || u.handleStyle,
      }));
      return {
        ...inspectedBase,
        ...visualHexPatch,
        title: draft.title,
        shortLabel: draft.title,
        subtitle: draft.subtitle,
        skinLabel: draft.subtitle,
        customStagesNote: draft.customStagesNote,
        overlayMode: draft.overlayMode || inspectedBase.overlayMode || 'full_overlay',
        finishId: draft.finishId || inspectedBase.finishId || 'finish_melamine',
        requiresVeneerPress: (draft.finishId || inspectedBase.finishId) === 'finish_veneer_press',
        baseMode: draft.baseMode,
        backType: draft.backType,
        handleStyle: draft.handleStyle,
        width: draft.width,
        height: draft.height,
        roomConfig: {
          ...(inspectedBase.roomConfig || {}),
          shape: nextShape,
          backWallMm: draft.width,
          leftWallMm:
            nextShape === 'straight'
              ? inspectedBase.roomConfig?.leftWallMm ?? 0
              : Math.max(600, Number(inspectedBase.roomConfig?.leftWallMm) || 2600),
          rightWallMm:
            nextShape === 'u_shape'
              ? Math.max(600, Number(inspectedBase.roomConfig?.rightWallMm) || 2400)
              : inspectedBase.roomConfig?.rightWallMm ?? 0,
          ceilingHeightMm: draft.height,
        },
        units: reconcileWallUnitsForShape(
          mappedUnits,
          nextShape,
          draft.shapeUnitAction || 'move_back',
        ),
      };
    }

    const nextUnitSpec = {
      ...(inspectedBase.unitSpec || {}),
      ...visualHexPatch,
      width: draft.width,
      height: draft.height,
      depth: draft.depth,
      doorMaterialId: draft.doorMaterialId,
      carcassMaterialId: draft.carcassMaterialId,
      doorStyle: draft.doorStyle,
      overlayMode: draft.overlayMode || 'full_overlay',
      finishId: draft.finishId || 'finish_melamine',
      requiresVeneerPress: draft.finishId === 'finish_veneer_press',
      baseMode: draft.baseMode,
      backType: draft.backType,
      handleStyle: draft.handleStyle,
      coffeeStyle: draft.coffeeStyle,
      utilities: draft.utilities || [],
      ...(inspectedBase.unitSpec?.curvedConfig
        ? {
            curvedConfig: {
              ...inspectedBase.unitSpec.curvedConfig,
              length: draft.width,
              depth: draft.depth,
              height: draft.height,
              doorColorHex: visualHexPatch.doorColorHex,
              accentColorHex: visualHexPatch.accentColorHex,
            },
          }
        : {}),
    };

    return {
      ...inspectedBase,
      ...visualHexPatch,
      title: draft.title,
      shortLabel: draft.title,
      subtitle: draft.subtitle,
      skinLabel: draft.subtitle,
      customStagesNote: draft.customStagesNote,
      width: draft.width,
      height: draft.height,
      depth: draft.depth,
      overlayMode: draft.overlayMode || 'full_overlay',
      finishId: draft.finishId || 'finish_melamine',
      requiresVeneerPress: draft.finishId === 'finish_veneer_press',
      baseMode: draft.baseMode,
      backType: draft.backType,
      handleStyle: draft.handleStyle,
      coffeeStyle: draft.coffeeStyle,
      unitSpec: nextUnitSpec,
    };
  }, [inspectedBase, draft]);

  const stagesData = useMemo(
    () => (liveDraftDesign ? buildDesignProductionStages(liveDraftDesign, catalogs) : null),
    [liveDraftDesign, catalogs]
  );

  const openInspector = (design) => {
    const spec = design.unitSpec || design.units?.[0] || {};
    setInspectedId(design.id);
    setStageTab('stages');
    setDraft({
      title: design.title || '',
      subtitle: design.subtitle || design.skinLabel || '',
      width: Number(design.scope === 'kitchen' ? design.roomConfig?.backWallMm || design.width || 4000 : spec.width || design.width || 800),
      height: Number(design.scope === 'kitchen' ? design.roomConfig?.ceilingHeightMm || design.height || 2800 : spec.height || design.height || 850),
      depth: Number(spec.depth || design.depth || 560),
      shape: design.roomConfig?.shape || 'straight',
      shapeUnitAction: 'move_back',
      doorMaterialId: spec.doorMaterialId || 'oak_18',
      carcassMaterialId: spec.carcassMaterialId || 'white_16',
      paletteId: design.paletteId || spec.paletteId || '',
      paletteLabel: design.paletteLabel || spec.paletteLabel || '',
      doorColorHex: design.doorColorHex || spec.doorColorHex || '',
      accentColorHex: design.accentColorHex || spec.accentColorHex || '',
      carcassColorHex: design.carcassColorHex || spec.carcassColorHex || '',
      countertopColorHex: design.countertopColorHex || spec.countertopColorHex || '',
      doorStyle: spec.doorStyle || 'flat',
      overlayMode: design.overlayMode || spec.overlayMode || 'full_overlay',
      finishId: design.finishId || spec.finishId || (spec.requiresVeneerPress ? 'finish_veneer_press' : 'finish_melamine'),
      baseMode: design.baseMode || spec.baseMode || 'legs_plinth',
      backType: design.backType || spec.backType || 'fiber_4',
      handleStyle: design.handleStyle || spec.handleStyle || 'bar',
      coffeeStyle: design.coffeeStyle || spec.coffeeStyle || 'modern_liner',
      utilities: Array.isArray(spec.utilities) ? spec.utilities.map((u) => ({ ...u })) : [],
      customStagesNote: design.customStagesNote || '',
    });
  };

  const closeInspector = () => {
    setInspectedId(null);
    setDraft(null);
  };

  const handleToggleUtility = (preset) => {
    if (!draft) return;
    const exists = (draft.utilities || []).some((u) => u.kind === preset.kind);
    const nextUtils = exists
      ? draft.utilities.filter((u) => u.kind !== preset.kind)
      : [
          ...(draft.utilities || []),
          { id: `ut_${preset.kind}_${Date.now()}`, kind: preset.kind, ...preset.defaultSpec },
        ];
    setDraft((prev) => ({ ...prev, utilities: nextUtils }));
  };

  const handleSaveCustomization = () => {
    if (!liveDraftDesign || !inspectedBase) return;
    const patch = {
      title: liveDraftDesign.title,
      shortLabel: liveDraftDesign.title,
      subtitle: liveDraftDesign.subtitle,
      skinLabel: liveDraftDesign.subtitle,
      customStagesNote: liveDraftDesign.customStagesNote,
      width: liveDraftDesign.width,
      height: liveDraftDesign.height,
      depth: liveDraftDesign.depth,
      baseMode: liveDraftDesign.baseMode,
      backType: liveDraftDesign.backType,
      handleStyle: liveDraftDesign.handleStyle,
      coffeeStyle: liveDraftDesign.coffeeStyle,
      paletteId: liveDraftDesign.paletteId,
      paletteLabel: liveDraftDesign.paletteLabel,
      doorColorHex: liveDraftDesign.doorColorHex,
      accentColorHex: liveDraftDesign.accentColorHex,
      carcassColorHex: liveDraftDesign.carcassColorHex,
      countertopColorHex: liveDraftDesign.countertopColorHex,
      overlayMode: liveDraftDesign.overlayMode,
      finishId: liveDraftDesign.finishId,
      requiresVeneerPress: liveDraftDesign.requiresVeneerPress,
      visualTraits: liveDraftDesign.visualTraits,
      ...(inspectedBase.scope === 'kitchen'
        ? { roomConfig: liveDraftDesign.roomConfig, units: liveDraftDesign.units }
        : { unitSpec: liveDraftDesign.unitSpec }),
    };
    updateReadyDesign(inspectedBase.id, patch);
    showFlash(`تغییرات و مراحل «${liveDraftDesign.title}» ذخیره شد ✓`);
  };

  const handleCategoryChange = (catId) => {
    closeInspector();
    setRequestedCategory(catId);
    setSaveCatId(catId);
    setSaveScope(catId === 'full_kitchen' ? 'kitchen' : 'unit');
    setArchetypeFilter('all');
    setPage(1);
  };

  const handleSaveSubmit = (e) => {
    e.preventDefault();
    const saved = saveCurrentAsDesign({
      title: saveTitle,
      categoryId: effectiveSaveCatId,
      scope: saveScope,
      unitId: selectedUnit?.id,
    });
    if (saved) {
      setRequestedCategory(effectiveSaveCatId);
      setPage(1);
      setSaveTitle('');
      setSaveOpen(false);
      showFlash(`طرح «${saved.title}» اضافه شد ✓`);
    }
  };

  const handleAddCategory = (e) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    const created = addDesignCategory(newCatName);
    if (created) {
      setNewCatName('');
      closeInspector();
      setRequestedCategory(created.id);
      setSaveCatId(created.id);
      setPage(1);
      showFlash(`دسته‌بندی «${created.label}» با ۵۰۰ طرح ساخته شد ✓`);
    }
  };

  const handleCommitRename = (catId) => {
    if (editingCatName.trim()) {
      renameDesignCategory(catId, editingCatName);
      showFlash('نام دسته‌بندی ویرایش شد ✓');
    }
    setEditingCatId(null);
    setEditingCatName('');
  };

  const handleDeleteCategory = (cat) => {
    if (categories.length <= 1) return;
    deleteDesignCategory(cat.id);
    if (activeCategory === cat.id) {
      const next = categories.find((c) => c.id !== cat.id);
      if (next) setRequestedCategory(next.id);
    }
    closeInspector();
    showFlash(`دسته‌بندی «${cat.label}» حذف شد`);
  };

  const handleDeleteDesign = (design) => {
    if (inspectedId === design.id) closeInspector();
    deleteReadyDesign(design.id);
    showFlash(`طرح «${design.title}» حذف شد`);
  };

  const handleResetAll = () => {
    closeInspector();
    resetReadyDesigns();
    setRequestedCategory(categories[0]?.id || 'coffee_bar');
    setPage(1);
    showFlash('لیست پیش‌فرض طرح‌های آماده بازیابی شد ✓');
  };

  const prepareDesignForApply = (design) => {
    if (!design) return null;
    const sharedVisual = {
      ...(design.doorColorHex ? { doorColorHex: design.doorColorHex } : {}),
      ...(design.accentColorHex ? { accentColorHex: design.accentColorHex } : {}),
      ...(design.carcassColorHex ? { carcassColorHex: design.carcassColorHex } : {}),
      ...(design.countertopColorHex ? { countertopColorHex: design.countertopColorHex } : {}),
      ...(design.visualTraits ? { visualTraits: design.visualTraits } : {}),
      ...(design.overlayMode ? { overlayMode: design.overlayMode } : {}),
      ...(design.finishId ? { finishId: design.finishId } : {}),
      ...(design.requiresVeneerPress !== undefined ? { requiresVeneerPress: design.requiresVeneerPress } : {}),
      ...(design.paletteId ? { paletteId: design.paletteId } : {}),
      ...(design.paletteLabel ? { paletteLabel: design.paletteLabel } : {}),
      ...(design.archetypeId ? { archetypeId: design.archetypeId } : {}),
      ...(design.archetypeLabel ? { archetypeLabel: design.archetypeLabel } : {}),
    };

    if (design.scope === 'kitchen' && Array.isArray(design.units)) {
      return {
        ...design,
        ...sharedVisual,
        units: design.units.map((u) => ({
          ...sharedVisual,
          ...u,
          doorColorHex: u.doorColorHex || sharedVisual.doorColorHex,
          accentColorHex: u.accentColorHex || sharedVisual.accentColorHex,
          carcassColorHex: u.carcassColorHex || sharedVisual.carcassColorHex,
          countertopColorHex: u.countertopColorHex || sharedVisual.countertopColorHex,
          visualTraits: u.visualTraits || sharedVisual.visualTraits,
          overlayMode: u.overlayMode || sharedVisual.overlayMode,
          finishId: u.finishId || sharedVisual.finishId,
        })),
      };
    }

    return {
      ...design,
      ...sharedVisual,
      unitSpec: {
        ...sharedVisual,
        ...(design.unitSpec || {}),
        doorColorHex: design.unitSpec?.doorColorHex || sharedVisual.doorColorHex,
        accentColorHex: design.unitSpec?.accentColorHex || sharedVisual.accentColorHex,
        carcassColorHex: design.unitSpec?.carcassColorHex || sharedVisual.carcassColorHex,
        countertopColorHex: design.unitSpec?.countertopColorHex || sharedVisual.countertopColorHex,
        visualTraits: design.unitSpec?.visualTraits || sharedVisual.visualTraits,
        overlayMode: design.unitSpec?.overlayMode || sharedVisual.overlayMode,
        finishId: design.unitSpec?.finishId || sharedVisual.finishId,
      },
    };
  };

  const handleAddToCurrentKitchen = (design) => {
    const prepared = prepareDesignForApply(design);
    if (!prepared) return;
    if (typeof addUnitToCurrentKitchen === 'function') {
      addUnitToCurrentKitchen(prepared);
    } else {
      applyCatalogDesign(prepared, { replaceKitchen: false });
    }
    onClose?.();
  };

  const handleReplaceProject = (design) => {
    const prepared = prepareDesignForApply(design);
    if (!prepared) return;
    applyCatalogDesign(prepared, { replaceKitchen: true });
    onClose?.();
  };

  const handlePickDesign = (design) => {
    const prepared = prepareDesignForApply(design);
    if (!prepared) return;
    applyCatalogDesign(prepared, { replaceKitchen: prepared.scope === 'kitchen' });
    onClose?.();
  };

  const isCoffeeInspect =
    liveDraftDesign?.unitType === 'coffee_bar' || liveDraftDesign?.unitSpec?.unitType === 'coffee_bar';

  return (
    <div style={overlay} onClick={onClose} dir="rtl">
      <div style={modal} role="dialog" aria-modal="true" aria-label="کتابخانه طرح‌های آماده" onClick={(e) => e.stopPropagation()}>
        {/* هدر یکپارچه */}
        <div style={header}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={badgeIcon}><Sparkles size={18} /></div>
            <div>
              <h3 style={{ margin: 0, fontSize: 16 }}>کتابخانه ۵۵۰۰+ یونیت و طرح‌های آماده</h3>
              <span style={{ fontSize: 11, color: 'var(--t-text-faint)' }}>
                ۵۰۰ طرح قابل ویرایش در هر یک از ۱۱ دسته • نمایش زنده مراحل برش، پرس روکش، نوار، CNC، وکیوم و رنگ
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => {
                setSaveCatId(activeCategory);
                setSaveScope(activeCategory === 'full_kitchen' ? 'kitchen' : 'unit');
                setSaveOpen((v) => !v);
                setManageCatsOpen(false);
              }}
              style={saveToggleBtn}
            >
              <PlusCircle size={14} />
              <span>افزودن طرح جدید</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setManageCatsOpen((v) => !v);
                setSaveOpen(false);
              }}
              style={catManageBtn}
            >
              <FolderCog size={14} />
              <span>مدیریت دسته‌بندی‌ها</span>
            </button>
            <button
              type="button"
              onClick={handleResetAll}
              style={resetBtn}
              title="بازگردانی طرح‌ها و دسته‌های اولیه"
            >
              <RotateCcw size={13} />
              <span>پیش‌فرض</span>
            </button>
            <button type="button" onClick={onClose} style={closeBtn} aria-label="بستن">
              <X size={16} />
            </button>
          </div>
        </div>

        {/* پنل افزودن طرح فعلی */}
        {saveOpen && (
          <form onSubmit={handleSaveSubmit} style={saveFormBox}>
            <strong style={{ fontSize: 12, color: 'var(--t-text)' }}>
              افزودن طرح جدید از پروژه فعلی به لیست طرح‌های آماده:
            </strong>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 6 }}>
              <input
                type="text"
                placeholder="نام طرح (مثلاً: کافی‌بار مرمر مشکی با لوله گاز چپ)"
                value={saveTitle}
                onChange={(e) => setSaveTitle(e.target.value)}
                style={{ ...inputField, flex: 1, minWidth: 220 }}
              />
              <select value={saveScope} onChange={(e) => setSaveScope(e.target.value)} style={selectField}>
                <option value="unit">
                  فقط یونیت انتخاب‌شده ({selectedUnit?.title || 'اولین یونیت'})
                </option>
                <option value="kitchen">
                  کل چیدمان آشپزخانه ({wallUnits.length} یونیت)
                </option>
              </select>
              <select value={effectiveSaveCatId} onChange={(e) => setSaveCatId(e.target.value)} style={selectField}>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
              <button type="submit" style={primaryBtn}>ثبت طرح</button>
            </div>
          </form>
        )}

        {/* پنل مدیریت دسته‌بندی‌ها */}
        {manageCatsOpen && (
          <div style={catManagePanel}>
            <form onSubmit={handleAddCategory} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 12, color: 'var(--t-text)' }}>دسته‌بندی جدید (خودکار ۵۰۰ طرح تولید می‌شود):</strong>
              <input
                type="text"
                placeholder="مثلاً: کلوزت روبه‌رو، میز بار، پنتری..."
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                style={{ ...inputField, flex: 1, minWidth: 200 }}
              />
              <button type="submit" style={primaryBtn}>+ افزودن دسته</button>
            </form>

            <div style={catManageGrid}>
              {categories.map((c) => {
                const isEditing = editingCatId === c.id;
                const count = countByCat.get(c.id) || 0;
                return (
                  <div key={c.id} style={catManageItem}>
                    {isEditing ? (
                      <div style={{ display: 'flex', gap: 4, flex: 1 }}>
                        <input
                          type="text"
                          value={editingCatName}
                          onChange={(e) => setEditingCatName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleCommitRename(c.id);
                            if (e.key === 'Escape') {
                              e.preventDefault();
                              e.stopPropagation();
                              setEditingCatId(null);
                            }
                          }}
                          style={{ ...inputField, padding: '3px 7px', flex: 1, fontSize: 11.5 }}
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => handleCommitRename(c.id)}
                          style={{ ...primaryBtn, padding: '3px 9px', fontSize: 11 }}
                        >
                          ذخیره
                        </button>
                      </div>
                    ) : (
                      <>
                        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--t-text)', flex: 1 }}>
                          {c.label} <small style={{ color: 'var(--t-text-faint)' }}>({count})</small>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCatId(c.id);
                            setEditingCatName(c.label);
                          }}
                          style={miniActionBtn}
                          title="ویرایش نام دسته"
                        >
                          <Pencil size={12} />
                        </button>
                        <button
                          type="button"
                          disabled={categories.length <= 1}
                          onClick={() => handleDeleteCategory(c)}
                          style={{
                            ...miniActionBtn,
                            color: categories.length <= 1 ? 'var(--t-text-faint)' : '#f87171',
                            opacity: categories.length <= 1 ? 0.45 : 1,
                          }}
                          title="حذف دسته‌بندی و طرح‌های داخلش"
                        >
                          <Trash2 size={12} />
                        </button>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {flashMsg && (
          <div style={flashBar}>
            <CheckCircle2 size={14} /> <span>{flashMsg}</span>
          </div>
        )}

        {/* نوار دسته‌بندی‌ها */}
        <div style={catRow}>
          {categories.map((c) => {
            const active = activeCategory === c.id;
            const count = countByCat.get(c.id) || 0;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => handleCategoryChange(c.id)}
                style={{
                  ...catChip,
                  background: active ? 'var(--t-accent)' : 'var(--t-bg-panel)',
                  color: active ? '#fff' : 'var(--t-text-soft)',
                  borderColor: active ? 'var(--t-accent)' : 'var(--t-border-strong)',
                }}
              >
                <span>{c.label}</span>
                <span style={{ opacity: 0.78, fontSize: 10 }}>({count})</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setManageCatsOpen(true)}
            style={addCatChip}
            title="افزودن یا مدیریت دسته‌بندی‌ها"
          >
            + دسته جدید
          </button>
        </div>

        {/* نمای بازرس شخصی‌سازی و تمام مراحل تولید OR شبکه کارت‌ها */}
        {liveDraftDesign && draft ? (
          <div style={inspectorShell}>
            {/* نوار بالای بازرس */}
            <div style={inspectorTopBar}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <button type="button" onClick={closeInspector} style={backBtn}>
                  <ArrowRight size={14} />
                  <span>بازگشت به فهرست ({filteredDesigns.length} طرح)</span>
                </button>
                <span style={inspectorCodeBadge}>{liveDraftDesign.code}</span>
                <strong style={{ fontSize: 13.5, color: 'var(--t-text)' }}>{liveDraftDesign.title}</strong>
              </div>

              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <button type="button" onClick={handleSaveCustomization} style={saveCustomBtn}>
                  <Save size={14} />
                  <span>ذخیره شخصی‌سازی</span>
                </button>
                {hasExistingKitchen ? (
                  <>
                    <button
                      type="button"
                      onClick={() => handleAddToCurrentKitchen(liveDraftDesign)}
                      style={appendKitchenBtn}
                    >
                      <PlusCircle size={14} />
                      <span>افزودن به آشپزخانه فعلی</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReplaceProject(liveDraftDesign)}
                      style={replaceProjectBtn}
                    >
                      <span>جایگزین کل پروژه</span>
                    </button>
                  </>
                ) : (
                  <button type="button" onClick={() => handlePickDesign(liveDraftDesign)} style={primaryBtn}>
                    <Check size={14} />
                    <span style={{ marginRight: 4 }}>افزودن به پروژه</span>
                  </button>
                )}
              </div>
            </div>

            {/* بدنه ۲ ستونه: راست شخصی‌سازی، چپ تمام مراحل تولید */}
            <div style={inspectorColumns}>
              {/* ستون راست: فرم شخصی‌سازی + پیش‌نمایش زنده */}
              <div style={inspectorEditCol}>
                <DesignRealThumb design={liveDraftDesign} height={175} radius={9} />

                <div style={formSection}>
                  <label style={fieldLabel}>نام طرح</label>
                  <input
                    type="text"
                    value={draft.title}
                    onChange={(e) => setDraft((p) => ({ ...p, title: e.target.value }))}
                    style={inputField}
                  />
                </div>

                <div style={formSection}>
                  <label style={fieldLabel}>توضیح فنی کوتاه</label>
                  <input
                    type="text"
                    value={draft.subtitle}
                    onChange={(e) => setDraft((p) => ({ ...p, subtitle: e.target.value }))}
                    style={inputField}
                  />
                </div>

                <div style={dimsRow}>
                  <div style={dimCell}>
                    <label style={fieldLabel}>{liveDraftDesign.scope === 'kitchen' ? 'طول دیوار (mm)' : 'عرض (mm)'}</label>
                    <NumericInput
                      min={200}
                      max={25000}
                      step={10}
                      value={Math.round(draft.width || 800)}
                      onChange={(val) => setDraft((p) => ({ ...p, width: val }))}
                      style={inputField}
                    />
                  </div>
                  <div style={dimCell}>
                    <label style={fieldLabel}>{liveDraftDesign.scope === 'kitchen' ? 'ارتفاع سقف (mm)' : 'ارتفاع (mm)'}</label>
                    <NumericInput
                      min={200}
                      max={6000}
                      step={10}
                      value={Math.round(draft.height || 850)}
                      onChange={(val) => setDraft((p) => ({ ...p, height: val }))}
                      style={inputField}
                    />
                  </div>
                  {liveDraftDesign.scope !== 'kitchen' ? (
                    <div style={dimCell}>
                      <label style={fieldLabel}>عمق (mm)</label>
                      <NumericInput
                        min={100}
                        max={3000}
                        step={10}
                        value={Math.round(draft.depth || 560)}
                        onChange={(val) => setDraft((p) => ({ ...p, depth: val }))}
                        style={inputField}
                      />
                    </div>
                  ) : (
                    <div style={dimCell}>
                      <label style={fieldLabel}>فرم چیدمان</label>
                      <select
                        value={draft.shape || 'straight'}
                        onChange={(e) => {
                          const nextShape = e.target.value;
                          setDraft((p) => ({
                            ...p,
                            shape: nextShape,
                            shapeUnitAction:
                              nextShape === 'straight' && p.shapeUnitAction === 'move_left'
                                ? 'move_back'
                                : p.shapeUnitAction || 'move_back',
                          }));
                        }}
                        style={selectField}
                      >
                        <option value="straight">خطی (Straight)</option>
                        <option value="l_shape">ال شکل (L-Shape)</option>
                        <option value="u_shape">یو شکل (U-Shape)</option>
                      </select>
                    </div>
                  )}
                </div>

                {liveDraftDesign.scope === 'kitchen' &&
                  (() => {
                    const targetShape = draft.shape || 'straight';
                    const conflictUnits = getUnitsOnDisallowedWalls(
                      inspectedBase?.units || [],
                      targetShape,
                    );
                    if (conflictUnits.length === 0) return null;
                    return (
                      <div style={formSection}>
                        <label style={fieldLabel}>
                          تکلیف {conflictUnits.length} یونیت روی دیوار حذف‌شده
                        </label>
                        <select
                          value={draft.shapeUnitAction || 'move_back'}
                          onChange={(e) =>
                            setDraft((p) => ({ ...p, shapeUnitAction: e.target.value }))
                          }
                          style={selectField}
                        >
                          <option value="move_back">انتقال به دیوار پشت</option>
                          {targetShape === 'l_shape' && (
                            <option value="move_left">انتقال به دیوار چپ</option>
                          )}
                          <option value="delete">حذف یونیت‌های دیوار حذف‌شده</option>
                        </select>
                      </div>
                    );
                  })()}

                <div style={formSection}>
                  <label style={fieldLabel}>پالت رنگی معماری (دو رنگ / تک‌رنگ)</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span
                      style={{
                        ...swatchPairWrap,
                        flexShrink: 0,
                      }}
                      title={draft.paletteLabel || 'پالت رنگ طرح'}
                    >
                      <span style={{ ...swatchDot, background: draft.doorColorHex || '#1f2328' }} />
                      <span style={{ ...swatchDot, background: draft.accentColorHex || '#c49a6c', marginRight: -4 }} />
                    </span>
                    <select
                      value={draft.paletteId || ''}
                      onChange={(e) => {
                        const pal = ARCHITECTURAL_PALETTES.find((p) => p.id === e.target.value);
                        if (!pal) return;
                        setDraft((p) => ({
                          ...p,
                          paletteId: pal.id,
                          paletteLabel: pal.label,
                          doorColorHex: pal.doorColorHex,
                          accentColorHex: pal.accentColorHex,
                          carcassColorHex: pal.carcassColorHex,
                          countertopColorHex: pal.countertopColorHex,
                          doorMaterialId: pal.doorMaterialId || p.doorMaterialId,
                          carcassMaterialId: pal.carcassMaterialId || p.carcassMaterialId,
                          finishId: pal.finishId || p.finishId,
                        }));
                      }}
                      style={selectField}
                    >
                      {!draft.paletteId && <option value="">رنگ فعلی طرح</option>}
                      {ARCHITECTURAL_PALETTES.map((pal) => (
                        <option key={pal.id} value={pal.id}>{pal.label}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div style={dimsRow}>
                  <div style={dimCell}>
                    <label style={fieldLabel}>متریال درب / نما</label>
                    <select
                      value={draft.doorMaterialId}
                      onChange={(e) => setDraft((p) => ({ ...p, doorMaterialId: e.target.value }))}
                      style={selectField}
                    >
                      {MAT_VARIANT_META.map((m) => (
                        <option key={m.id} value={m.id}>{m.label}</option>
                      ))}
                    </select>
                  </div>
                  <div style={dimCell}>
                    <label style={fieldLabel}>متریال بدنه</label>
                    <select
                      value={draft.carcassMaterialId}
                      onChange={(e) => setDraft((p) => ({ ...p, carcassMaterialId: e.target.value }))}
                      style={selectField}
                    >
                      {CARCASS_OPTIONS.map((m) => (
                        <option key={m.id} value={m.id}>{m.label}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div style={dimsRow}>
                  <div style={dimCell}>
                    <label style={fieldLabel}>طرح درب</label>
                    <select
                      value={draft.doorStyle}
                      onChange={(e) => setDraft((p) => ({ ...p, doorStyle: e.target.value }))}
                      style={selectField}
                    >
                      {DOOR_STYLE_META.map((s) => (
                        <option key={s.id} value={s.id}>{s.label}</option>
                      ))}
                    </select>
                  </div>
                  {!hideHardware && (
                    <div style={dimCell}>
                      <label style={fieldLabel}>نوع دستگیره</label>
                      <select
                        value={draft.handleStyle}
                        onChange={(e) => setDraft((p) => ({ ...p, handleStyle: e.target.value }))}
                        style={selectField}
                      >
                        {HANDLE_STYLE_OPTIONS.map((h) => (
                          <option key={h.id} value={h.id}>{h.label}</option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <div style={dimsRow}>
                  <div style={dimCell}>
                    <label style={fieldLabel}>اورلی درب (Polyboard)</label>
                    <select
                      value={draft.overlayMode || 'full_overlay'}
                      onChange={(e) => setDraft((p) => ({ ...p, overlayMode: e.target.value }))}
                      style={selectField}
                    >
                      {OVERLAY_MODE_OPTIONS.map((o) => (
                        <option key={o.id} value={o.id}>{o.label}</option>
                      ))}
                    </select>
                  </div>
                  <div style={dimCell}>
                    <label style={fieldLabel}>پرداخت و فرایند کارگاه</label>
                    <select
                      value={draft.finishId || 'finish_melamine'}
                      onChange={(e) => setDraft((p) => ({ ...p, finishId: e.target.value }))}
                      style={selectField}
                    >
                      {FINISH_PROCESS_OPTIONS.map((f) => (
                        <option key={f.id} value={f.id}>{f.label}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div style={dimsRow}>
                  <div style={dimCell}>
                    <label style={fieldLabel}>نوع پایه و پاخور</label>
                    <select
                      value={draft.baseMode}
                      onChange={(e) => setDraft((p) => ({ ...p, baseMode: e.target.value }))}
                      style={selectField}
                    >
                      {BASE_MODE_OPTIONS.map((b) => (
                        <option key={b.id} value={b.id}>{b.short}</option>
                      ))}
                    </select>
                  </div>
                  <div style={dimCell}>
                    <label style={fieldLabel}>نوع پشت یونیت</label>
                    <select
                      value={draft.backType}
                      onChange={(e) => setDraft((p) => ({ ...p, backType: e.target.value }))}
                      style={selectField}
                    >
                      {BACK_TYPE_OPTIONS.map((b) => (
                        <option key={b.id} value={b.id}>{b.short}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {isCoffeeInspect && (
                  <div style={formSection}>
                    <label style={fieldLabel}>مکانیزم کافی‌بار</label>
                    <select
                      value={draft.coffeeStyle || 'modern_liner'}
                      onChange={(e) => setDraft((p) => ({ ...p, coffeeStyle: e.target.value }))}
                      style={selectField}
                    >
                      {COFFEE_STYLE_OPTIONS.map((c) => (
                        <option key={c.id} value={c.id}>{c.label}</option>
                      ))}
                    </select>
                  </div>
                )}

                {liveDraftDesign.scope !== 'kitchen' && (
                  <div style={formSection}>
                    <label style={fieldLabel}>تأسیسات و برش عبور (گاز / آب / ستون / پریز)</label>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {UTILITY_PRESETS.map((preset) => {
                        const active = (draft.utilities || []).some((u) => u.kind === preset.kind);
                        return (
                          <button
                            key={preset.kind}
                            type="button"
                            onClick={() => handleToggleUtility(preset)}
                            style={{
                              ...utilityToggleBtn,
                              background: active ? 'var(--t-accent)' : 'var(--t-bg-app)',
                              color: active ? '#fff' : 'var(--t-text-soft)',
                              borderColor: active ? 'var(--t-accent)' : 'var(--t-border-strong)',
                            }}
                          >
                            {active ? `✓ ${preset.label.replace('+ ', '')}` : preset.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div style={formSection}>
                  <label style={fieldLabel}>یادداشت اختصاصی کارگاه (در مراحل تولید ثبت می‌شود)</label>
                  <textarea
                    rows={2}
                    placeholder="مثلاً: جهت رگه افقی، نوار ۲ میل لب‌گرد، کنترل تراز با سنگ..."
                    value={draft.customStagesNote}
                    onChange={(e) => setDraft((p) => ({ ...p, customStagesNote: e.target.value }))}
                    style={{ ...inputField, resize: 'vertical', minHeight: 54 }}
                  />
                </div>
              </div>

              {/* ستون چپ: نمایش کامل و زنده مراحل تولید */}
              <div style={inspectorStagesCol}>
                <div
                  style={{
                    padding: '7px 10px',
                    borderRadius: 8,
                    background: 'rgba(14,165,233,0.1)',
                    border: '1px solid rgba(14,165,233,0.32)',
                    fontSize: 11.5,
                    fontWeight: 700,
                    color: 'var(--t-text)',
                    lineHeight: 1.6,
                  }}
                >
                  مسیر زنده کارگاه:{' '}
                  <span style={{ color: 'var(--t-accent-light)' }}>
                    {summarizeDesignProduction(liveDraftDesign.scope === 'kitchen' ? liveDraftDesign : liveDraftDesign.unitSpec || liveDraftDesign).stageShort}
                  </span>
                </div>
                <div style={stageStatsRow}>
                  <div style={statPill}>
                    <strong>{stagesData?.stages?.length || 0}</strong> ایستگاه تولید
                  </div>
                  <div style={statPill}>
                    <strong>{stagesData?.totals?.pieceCount || 0}</strong> قطعه برش
                  </div>
                  <div style={statPill}>
                    <strong>{stagesData?.totals?.areaM2 || 0}</strong> m² ورق
                  </div>
                  <div style={statPill}>
                    <strong>{stagesData?.totals?.pvcMeters || 0}</strong> m نوار PVC
                  </div>
                </div>

                <div style={subTabRow}>
                  <button
                    type="button"
                    onClick={() => setStageTab('stages')}
                    style={{
                      ...subTabBtn,
                      background: stageTab === 'stages' ? 'var(--t-accent)' : 'var(--t-bg-panel)',
                      color: stageTab === 'stages' ? '#fff' : 'var(--t-text-soft)',
                    }}
                  >
                    <Layers size={13} />
                    <span>مراحل تولید ({stagesData?.stages?.length || 0})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStageTab('parts')}
                    style={{
                      ...subTabBtn,
                      background: stageTab === 'parts' ? 'var(--t-accent)' : 'var(--t-bg-panel)',
                      color: stageTab === 'parts' ? '#fff' : 'var(--t-text-soft)',
                    }}
                  >
                    <span>ریز قطعات برش ({stagesData?.parts?.length || 0})</span>
                  </button>
                  {!hideHardware && (
                    <button
                      type="button"
                      onClick={() => setStageTab('hardware')}
                      style={{
                        ...subTabBtn,
                        background: stageTab === 'hardware' ? 'var(--t-accent)' : 'var(--t-bg-panel)',
                        color: stageTab === 'hardware' ? '#fff' : 'var(--t-text-soft)',
                      }}
                    >
                      <Wrench size={13} />
                      <span>یراق و اتصالات ({stagesData?.hardwareList?.length || 0})</span>
                    </button>
                  )}
                </div>

                <div style={stageScrollArea}>
                  {stageTab === 'stages' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {(stagesData?.stages || []).map((st) => (
                        <div key={`${st.stationId}_${st.stepNumber}`} style={stageCard}>
                          <div style={stageCardHead}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <span style={{ ...stepCircle, background: st.color || 'var(--t-accent)' }}>
                                {st.stepNumber}
                              </span>
                              <strong style={{ fontSize: 13, color: 'var(--t-text)' }}>{st.label}</strong>
                            </div>
                            <span style={tagPill}>{st.partCount} عملیات/قطعه</span>
                          </div>

                          <ul style={opsList}>
                            {(st.operations || []).map((op, i) => (
                              <li key={`${st.stationId}_op_${i}`}>{op}</li>
                            ))}
                          </ul>

                          {Array.isArray(st.partsList) && st.partsList.length > 0 && (
                            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 6 }}>
                              {st.partsList.slice(0, 8).map((pName, i) => (
                                <span key={`${st.stationId}_pn_${i}`} style={partChip}>{pName}</span>
                              ))}
                              {st.partsList.length > 8 && (
                                <span style={partChip}>+{st.partsList.length - 8} قطعه دیگر</span>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {stageTab === 'parts' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {(stagesData?.parts || []).map((p) => (
                        <div key={p.id} style={partRow}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                            <strong style={{ fontSize: 12, color: 'var(--t-text)' }}>
                              {p.name} {p.count > 1 ? `(${p.count} عدد)` : ''}
                            </strong>
                            <span style={{ fontSize: 11.5, fontFamily: 'monospace', color: 'var(--t-text-soft)' }} dir="ltr">
                              {Math.round(p.width || 0)}×{Math.round(p.height || p.length || 0)} mm
                            </span>
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4, flexWrap: 'wrap', gap: 4 }}>
                            <span style={{ fontSize: 10.5, color: 'var(--t-text-mute)' }}>
                              {p.materialLabel || p.materialId || 'ورق بدنه'}
                            </span>
                            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                              {(p.route || []).map((r, rIdx) => (
                                <span
                                  key={`${p.id}_r_${rIdx}`}
                                  style={{ ...routeBadge, borderColor: r.color || 'var(--t-border-strong)' }}
                                >
                                  {r.label}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {!hideHardware && stageTab === 'hardware' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {(stagesData?.hardwareList || []).length === 0 ? (
                        <p style={{ fontSize: 12, color: 'var(--t-text-mute)' }}>
                          یراق خاصی برای این پیکربندی ثبت نشده است.
                        </p>
                      ) : (
                        (stagesData?.hardwareList || []).map((hw, i) => (
                          <div key={`${hw.label}_${i}`} style={partRow}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <strong style={{ fontSize: 12, color: 'var(--t-text)' }}>{hw.label}</strong>
                              <span style={statPill}>{hw.qty} عدد</span>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* نوار زیرسبک‌ها (۱۲ آرکتایپ معماری دسته فعال) */}
            {categoryArchetypes.length > 0 && (
              <div style={archetypeRow}>
                <button
                  type="button"
                  onClick={() => { setArchetypeFilter('all'); setPage(1); }}
                  style={{
                    ...archetypeChip,
                    background: archetypeFilter === 'all' ? 'rgba(14,165,233,0.16)' : 'var(--t-bg-panel)',
                    color: archetypeFilter === 'all' ? 'var(--t-accent-light, var(--t-accent))' : 'var(--t-text-soft)',
                    borderColor: archetypeFilter === 'all' ? 'var(--t-accent)' : 'var(--t-border)',
                  }}
                >
                  <span>همه زیرسبک‌ها</span>
                  <span style={archetypeCountBadge}>{allCategoryDesigns.length}</span>
                </button>
                {categoryArchetypes.map((arch) => {
                  const active = archetypeFilter === arch.archetypeId;
                  const cnt = archetypeCounts.get(arch.archetypeId) || 0;
                  return (
                    <button
                      key={arch.archetypeId}
                      type="button"
                      onClick={() => { setArchetypeFilter(arch.archetypeId); setPage(1); }}
                      style={{
                        ...archetypeChip,
                        background: active ? 'rgba(14,165,233,0.16)' : 'var(--t-bg-panel)',
                        color: active ? 'var(--t-accent-light, var(--t-accent))' : 'var(--t-text-soft)',
                        borderColor: active ? 'var(--t-accent)' : 'var(--t-border)',
                      }}
                      title={arch.archetypeLabel}
                    >
                      <span>{arch.archetypeLabel}</span>
                      <span style={archetypeCountBadge}>{cnt}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* فیلتر و جستجو */}
            <div style={filterBar}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 190 }}>
                <Search size={14} color="var(--t-text-faint)" />
                <input
                  type="text"
                  placeholder="جستجو در ۵۰۰ طرح یکتا (زیرسبک، رنگ، کد یا ویژگی)..."
                  value={searchText}
                  onChange={(e) => { setSearchText(e.target.value); setPage(1); }}
                  style={{ ...inputField, width: '100%' }}
                />
              </div>

              <select
                value={finishFilter}
                onChange={(e) => { setFinishFilter(e.target.value); setPage(1); }}
                style={{ ...selectField, width: 'auto', minWidth: 132 }}
                title="فیلتر فرآیند ساخت کارگاه"
              >
                <option value="all">همه فرآیندها</option>
                {FINISH_PROCESS_OPTIONS.map((f) => (
                  <option key={f.id} value={f.id}>{f.short || f.label}</option>
                ))}
              </select>

              <div style={paletteSelectWrap} title="فیلتر پالت رنگی و تم معماری">
                <span style={swatchPairWrap}>
                  <span
                    style={{
                      ...swatchDot,
                      background: selectedPaletteObj
                        ? selectedPaletteObj.doorColorHex
                        : 'conic-gradient(#1f2328, #c49a6c, #4a5d4e, #1e344b, #9c5644, #f8fafc)',
                    }}
                  />
                  {selectedPaletteObj && (
                    <span
                      style={{
                        ...swatchDot,
                        background: selectedPaletteObj.accentColorHex,
                        marginRight: -4,
                      }}
                    />
                  )}
                </span>
                <select
                  value={paletteFilter}
                  onChange={(e) => { setPaletteFilter(e.target.value); setPage(1); }}
                  style={paletteSelectInner}
                >
                  <option value="all">همه رنگ‌ها (۱۸ پالت)</option>
                  {ARCHITECTURAL_PALETTES.map((p) => (
                    <option key={p.id} value={p.id}>{p.label}</option>
                  ))}
                </select>
              </div>

              <select
                value={baseFilter}
                onChange={(e) => { setBaseFilter(e.target.value); setPage(1); }}
                style={{ ...selectField, width: 'auto', minWidth: 126 }}
              >
                <option value="all">همه پایه و پاخور</option>
                {BASE_MODE_OPTIONS.map((o) => (
                  <option key={o.id} value={o.id}>{o.short}</option>
                ))}
              </select>

              <select
                value={backFilter}
                onChange={(e) => { setBackFilter(e.target.value); setPage(1); }}
                style={{ ...selectField, width: 'auto', minWidth: 118 }}
              >
                <option value="all">همه پشت یونیت</option>
                {BACK_TYPE_OPTIONS.map((o) => (
                  <option key={o.id} value={o.id}>{o.short}</option>
                ))}
              </select>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchText('');
                    setArchetypeFilter('all');
                    setFinishFilter('all');
                    setPaletteFilter('all');
                    setBaseFilter('all');
                    setBackFilter('all');
                    setPage(1);
                  }}
                  style={clearFilterBtn}
                  title="پاک‌کردن همه فیلترها"
                >
                  پاک‌سازی
                </button>
              )}

              <span style={{ fontSize: 11, color: 'var(--t-text-faint)', whiteSpace: 'nowrap' }}>
                {filteredDesigns.length} طرح
              </span>
            </div>

            {/* شبکه طرح‌های آماده با تامبنیل واقعی */}
            <div style={gridArea}>
              {visibleItems.length === 0 ? (
                <div style={emptyBox}>
                  <p style={{ margin: 0, fontSize: 13, color: 'var(--t-text-mute)' }}>
                    در این دسته‌بندی طرحی مطابق فیلتر انتخابی شما پیدا نشد.
                  </p>
                  <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                    <button
                      type="button"
                      onClick={() => {
                        setSaveCatId(activeCategory);
                        setSaveOpen(true);
                      }}
                      style={primaryBtn}
                    >
                      + افزودن طرح جدید به این دسته
                    </button>
                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchText('');
                          setArchetypeFilter('all');
                          setFinishFilter('all');
                          setPaletteFilter('all');
                          setBaseFilter('all');
                          setBackFilter('all');
                          setPage(1);
                        }}
                        style={pageBtn}
                      >
                        نمایش همه طرح‌های دسته
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div style={cardsGrid}>
                  {visibleItems.map((d) => {
                    const cardDoorHex = d.doorColorHex || d.unitSpec?.doorColorHex || d.units?.[0]?.doorColorHex;
                    const cardAccentHex = d.accentColorHex || d.unitSpec?.accentColorHex || d.units?.[0]?.accentColorHex;
                    const cardTags = Array.isArray(d.tags) ? d.tags.slice(0, 3) : [];
                    return (
                    <div key={d.id} style={designCard}>
                      <div style={{ position: 'relative' }}>
                        <DesignRealThumb design={d} height={118} radius={7} />
                        <span style={codePill}>{d.code}</span>
                        {d.isCustom && <span style={myBadge}>طرح شما</span>}
                        {!d.isCustom && d.isCustomized && <span style={editedBadge}>سفارشی‌شده</span>}
                      </div>

                      {(d.archetypeLabel || cardDoorHex) && (
                        <div style={cardMetaTopRow}>
                          {d.archetypeLabel && (
                            <span style={archetypeCardBadge} title={d.archetypeLabel}>
                              {d.archetypeLabel}
                            </span>
                          )}
                          {cardDoorHex && (
                            <span
                              style={swatchPairWrap}
                              title={d.paletteLabel || 'پالت رنگی طرح'}
                            >
                              <span style={{ ...swatchDot, background: cardDoorHex }} />
                              {cardAccentHex && (
                                <span style={{ ...swatchDot, background: cardAccentHex, marginRight: -4 }} />
                              )}
                            </span>
                          )}
                        </div>
                      )}

                      <div style={{ fontWeight: 800, fontSize: 11.5, color: 'var(--t-text)', lineHeight: 1.4, marginTop: 2 }}>
                        {d.title}
                      </div>
                      {(d.subtitle || d.skinLabel) && (
                        <div style={{ fontSize: 10.5, color: 'var(--t-text-mute)', lineHeight: 1.35 }}>
                          {d.subtitle || d.skinLabel}
                        </div>
                      )}

                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
                        <span style={dimBadgePill} dir="ltr">
                          {d.scope === 'kitchen'
                            ? `${Math.round(d.width || 3600)}×${Math.round(d.height || 2800)} mm`
                            : `${Math.round(d.width || 800)}×${Math.round(d.height || 850)}×${Math.round(d.depth || 560)} mm`}
                        </span>
                        {cardTags.map((tag, tIdx) => (
                          <span key={`${d.id}_tg_${tIdx}`} style={featureTagPill}>
                            {tag}
                          </span>
                        ))}
                        {cardTags.length === 0 && d.baseMode && (
                          <span style={tagPill}>{baseLabelMap.get(d.baseMode) || d.baseMode}</span>
                        )}
                        {cardTags.length === 0 && d.backType && (
                          <span style={tagPill}>{backLabelMap.get(d.backType) || d.backType}</span>
                        )}
                      </div>

                      {d.productionShort && (
                        <div style={stageMiniPill} title={d.productionShort}>
                          <Layers size={11} style={{ flexShrink: 0 }} />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
                            {d.stageCount || 4} مرحله: {d.productionShort}
                          </span>
                        </div>
                      )}

                      <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginTop: 'auto', paddingTop: 8 }}>
                        {hasExistingKitchen ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleAddToCurrentKitchen(d)}
                              style={cardAppendBtn}
                            >
                              <PlusCircle size={13} style={{ verticalAlign: 'middle', marginLeft: 4 }} />
                              <span>افزودن به آشپزخانه فعلی</span>
                            </button>
                            <div style={{ display: 'flex', gap: 5 }}>
                              <button
                                type="button"
                                onClick={() => handleReplaceProject(d)}
                                style={cardReplaceBtn}
                              >
                                جایگزین کل پروژه
                              </button>
                              <button
                                type="button"
                                onClick={() => openInspector(d)}
                                style={inspectBtn}
                                title="شخصی‌سازی ابعاد/متریال و مشاهده تمام مراحل تولید"
                              >
                                <SlidersHorizontal size={12} />
                                <span>شخصی‌سازی</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteDesign(d)}
                                style={delMiniBtn}
                                title="حذف این طرح از دسته‌بندی"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </>
                        ) : (
                          <div style={{ display: 'flex', gap: 5 }}>
                            <button type="button" onClick={() => handlePickDesign(d)} style={pickBtn}>
                              انتخاب
                            </button>
                            <button
                              type="button"
                              onClick={() => openInspector(d)}
                              style={inspectBtn}
                              title="شخصی‌سازی ابعاد/متریال و مشاهده تمام مراحل تولید"
                            >
                              <SlidersHorizontal size={12} />
                              <span>شخصی‌سازی و مراحل</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteDesign(d)}
                              style={delMiniBtn}
                              title="حذف این طرح از دسته‌بندی"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* صفحه‌بندی */}
            {totalPages > 1 && (
              <div style={footerBar}>
                <span style={{ fontSize: 11.5, color: 'var(--t-text-faint)' }}>
                  صفحه {safePage} از {totalPages} ({filteredDesigns.length} طرح)
                </span>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    style={pageBtn}
                  >
                    <ChevronRight size={14} /> قبلی
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    style={pageBtn}
                  >
                    بعدی <ChevronLeft size={14} />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

const overlay = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(2,6,23,0.78)',
  zIndex: 1150,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
};
const modal = {
  width: 'min(1220px, 96vw)',
  height: '91vh',
  background: 'var(--t-bg-modal)',
  border: '1px solid var(--t-border-strong)',
  borderRadius: 14,
  display: 'flex',
  flexDirection: 'column',
  overflow: 'hidden',
  boxShadow: '0 24px 60px rgba(0,0,0,0.45)',
};
const header = {
  padding: '12px 18px',
  borderBottom: '1px solid var(--t-border)',
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: 10,
  flexWrap: 'wrap',
};
const badgeIcon = {
  width: 34,
  height: 34,
  borderRadius: 8,
  background: 'var(--t-accent)',
  color: '#fff',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
};
const saveToggleBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  padding: '6px 12px',
  borderRadius: 7,
  border: '1px solid #10b981',
  background: 'rgba(16,185,129,0.12)',
  color: '#10b981',
  fontSize: 12,
  fontWeight: 800,
  cursor: 'pointer',
};
const catManageBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  padding: '6px 11px',
  borderRadius: 7,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-panel)',
  color: 'var(--t-text)',
  fontSize: 12,
  fontWeight: 700,
  cursor: 'pointer',
};
const resetBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '6px 10px',
  borderRadius: 7,
  border: '1px solid var(--t-border)',
  background: 'transparent',
  color: 'var(--t-text-mute)',
  fontSize: 11.5,
  cursor: 'pointer',
};
const closeBtn = {
  width: 32,
  height: 32,
  borderRadius: 7,
  border: '1px solid var(--t-border-strong)',
  background: 'transparent',
  color: 'var(--t-text-soft)',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
};
const saveFormBox = {
  padding: '10px 18px',
  background: 'rgba(16,185,129,0.08)',
  borderBottom: '1px solid var(--t-border)',
};
const catManagePanel = {
  padding: '12px 18px',
  background: 'var(--t-bg-app)',
  borderBottom: '1px solid var(--t-border)',
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
};
const catManageGrid = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
  gap: 8,
};
const catManageItem = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  padding: '6px 9px',
  borderRadius: 7,
  border: '1px solid var(--t-border)',
  background: 'var(--t-bg-panel)',
};
const miniActionBtn = {
  padding: 4,
  borderRadius: 5,
  border: '1px solid var(--t-border)',
  background: 'transparent',
  color: 'var(--t-text-soft)',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
};
const flashBar = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  padding: '7px 18px',
  background: 'rgba(16,185,129,0.14)',
  color: '#10b981',
  fontSize: 12,
  fontWeight: 700,
  borderBottom: '1px solid rgba(16,185,129,0.28)',
};
const catRow = {
  display: 'flex',
  gap: 7,
  padding: '10px 18px',
  overflowX: 'auto',
  borderBottom: '1px solid var(--t-border)',
  background: 'var(--t-bg-app)',
  flexShrink: 0,
};
const catChip = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  padding: '6px 12px',
  borderRadius: 999,
  border: '1px solid var(--t-border-strong)',
  fontSize: 12,
  fontWeight: 700,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
};
const addCatChip = {
  display: 'inline-flex',
  alignItems: 'center',
  padding: '6px 11px',
  borderRadius: 999,
  border: '1px dashed var(--t-accent)',
  background: 'transparent',
  color: 'var(--t-accent)',
  fontSize: 11.5,
  fontWeight: 700,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
};
const filterBar = {
  display: 'flex',
  gap: 7,
  padding: '8px 18px',
  borderBottom: '1px solid var(--t-border)',
  alignItems: 'center',
  flexWrap: 'wrap',
};
const archetypeRow = {
  display: 'flex',
  gap: 6,
  padding: '7px 18px',
  overflowX: 'auto',
  borderBottom: '1px solid var(--t-border)',
  background: 'var(--t-bg-modal)',
  flexShrink: 0,
  alignItems: 'center',
};
const archetypeChip = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  padding: '4px 10px',
  borderRadius: 999,
  border: '1px solid var(--t-border)',
  fontSize: 11,
  fontWeight: 700,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
  flexShrink: 0,
};
const archetypeCountBadge = {
  fontSize: 9.5,
  opacity: 0.78,
  padding: '0 4px',
  borderRadius: 999,
  background: 'rgba(148,163,184,0.16)',
};
const paletteSelectWrap = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  padding: '0 8px 0 4px',
  borderRadius: 6,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-panel)',
  height: 30,
};
const paletteSelectInner = {
  border: 'none',
  background: 'transparent',
  color: 'var(--t-text)',
  fontSize: 11.5,
  outline: 'none',
  padding: '4px 2px',
  maxWidth: 175,
};
const clearFilterBtn = {
  padding: '5px 9px',
  borderRadius: 6,
  border: '1px solid rgba(248,113,113,0.4)',
  background: 'rgba(239,68,68,0.1)',
  color: '#f87171',
  fontSize: 11,
  fontWeight: 700,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
};
const swatchPairWrap = {
  display: 'inline-flex',
  alignItems: 'center',
  flexShrink: 0,
};
const swatchDot = {
  width: 11,
  height: 11,
  borderRadius: '50%',
  border: '1px solid rgba(255,255,255,0.45)',
  boxShadow: '0 0 0 1px rgba(15,23,42,0.35)',
  display: 'inline-block',
};
const cardMetaTopRow = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 6,
  marginTop: 5,
};
const archetypeCardBadge = {
  fontSize: 9.5,
  fontWeight: 700,
  padding: '2px 6px',
  borderRadius: 4,
  background: 'rgba(14,165,233,0.12)',
  border: '1px solid rgba(14,165,233,0.28)',
  color: 'var(--t-accent-light, var(--t-accent))',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  maxWidth: '82%',
};
const dimBadgePill = {
  fontSize: 9.5,
  fontWeight: 700,
  padding: '2px 6px',
  borderRadius: 4,
  background: 'var(--t-bg-app)',
  border: '1px solid var(--t-border-strong)',
  color: 'var(--t-text-soft)',
};
const featureTagPill = {
  fontSize: 9.5,
  fontWeight: 700,
  padding: '2px 6px',
  borderRadius: 4,
  background: 'rgba(16,185,129,0.1)',
  border: '1px solid rgba(16,185,129,0.26)',
  color: '#10b981',
};
const inputField = {
  padding: '6px 10px',
  borderRadius: 6,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-panel)',
  color: 'var(--t-text)',
  fontSize: 12,
  width: '100%',
  boxSizing: 'border-box',
};
const selectField = {
  padding: '6px 9px',
  borderRadius: 6,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-panel)',
  color: 'var(--t-text)',
  fontSize: 11.5,
  width: '100%',
};
const primaryBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '6px 14px',
  borderRadius: 6,
  border: 'none',
  background: 'var(--t-accent)',
  color: '#fff',
  fontSize: 12,
  fontWeight: 700,
  cursor: 'pointer',
};
const saveCustomBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  padding: '6px 13px',
  borderRadius: 6,
  border: '1px solid #10b981',
  background: 'rgba(16,185,129,0.14)',
  color: '#10b981',
  fontSize: 12,
  fontWeight: 800,
  cursor: 'pointer',
};
const gridArea = {
  flex: 1,
  overflowY: 'auto',
  padding: '14px 18px',
};
const emptyBox = {
  padding: '48px 20px',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
};
const cardsGrid = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(238px, 1fr))',
  gap: 12,
};
const designCard = {
  display: 'flex',
  flexDirection: 'column',
  padding: 10,
  borderRadius: 10,
  border: '1px solid var(--t-border)',
  background: 'var(--t-bg-panel)',
  gap: 4,
};
const codePill = {
  position: 'absolute',
  top: 6,
  left: 6,
  fontSize: 9.5,
  fontWeight: 800,
  padding: '2px 6px',
  borderRadius: 4,
  background: 'rgba(15,23,42,0.82)',
  color: '#e2e8f0',
};
const myBadge = {
  position: 'absolute',
  top: 6,
  right: 6,
  fontSize: 9.5,
  fontWeight: 800,
  padding: '2px 6px',
  borderRadius: 4,
  background: '#10b981',
  color: '#fff',
};
const editedBadge = {
  position: 'absolute',
  top: 6,
  right: 6,
  fontSize: 9.5,
  fontWeight: 800,
  padding: '2px 6px',
  borderRadius: 4,
  background: '#f59e0b',
  color: '#fff',
};
const tagPill = {
  fontSize: 9.5,
  padding: '2px 6px',
  borderRadius: 4,
  background: 'var(--t-bg-app)',
  border: '1px solid var(--t-border)',
  color: 'var(--t-text-mute)',
};
const stageMiniPill = {
  display: 'flex',
  alignItems: 'center',
  gap: 5,
  fontSize: 10,
  padding: '4px 7px',
  borderRadius: 5,
  background: 'var(--t-bg-app)',
  border: '1px solid var(--t-border)',
  color: 'var(--t-text-soft)',
  marginTop: 4,
  maxWidth: '100%',
  boxSizing: 'border-box',
  overflow: 'hidden',
};
const pickBtn = {
  padding: '6px 10px',
  borderRadius: 6,
  border: 'none',
  background: 'var(--t-accent)',
  color: '#fff',
  fontSize: 11,
  fontWeight: 700,
  cursor: 'pointer',
};
const appendKitchenBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  padding: '6px 13px',
  borderRadius: 6,
  border: 'none',
  background: '#10b981',
  color: '#fff',
  fontSize: 12,
  fontWeight: 800,
  cursor: 'pointer',
};
const replaceProjectBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '6px 11px',
  borderRadius: 6,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-app)',
  color: 'var(--t-text-soft)',
  fontSize: 11.5,
  fontWeight: 700,
  cursor: 'pointer',
};
const cardAppendBtn = {
  width: '100%',
  padding: '7px 10px',
  borderRadius: 6,
  border: 'none',
  background: '#10b981',
  color: '#fff',
  fontSize: 11.5,
  fontWeight: 800,
  cursor: 'pointer',
  textAlign: 'center',
};
const cardReplaceBtn = {
  padding: '6px 8px',
  borderRadius: 6,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-app)',
  color: 'var(--t-text-mute)',
  fontSize: 10.5,
  fontWeight: 700,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
};
const inspectBtn = {
  flex: 1,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 4,
  padding: '6px 8px',
  borderRadius: 6,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-app)',
  color: 'var(--t-text)',
  fontSize: 10.5,
  fontWeight: 700,
  cursor: 'pointer',
};
const delMiniBtn = {
  padding: '6px 8px',
  borderRadius: 6,
  border: '1px solid rgba(239,68,68,0.4)',
  background: 'rgba(239,68,68,0.1)',
  color: '#f87171',
  cursor: 'pointer',
};
const footerBar = {
  padding: '8px 18px',
  borderTop: '1px solid var(--t-border)',
  background: 'var(--t-bg-modal)',
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
};
const pageBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '5px 10px',
  borderRadius: 6,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-panel)',
  color: 'var(--t-text)',
  fontSize: 11.5,
  cursor: 'pointer',
};
const inspectorShell = {
  flex: 1,
  display: 'flex',
  flexDirection: 'column',
  overflow: 'hidden',
};
const inspectorTopBar = {
  padding: '10px 18px',
  borderBottom: '1px solid var(--t-border)',
  background: 'var(--t-bg-panel)',
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: 10,
  flexWrap: 'wrap',
};
const backBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  padding: '5px 10px',
  borderRadius: 6,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-app)',
  color: 'var(--t-text)',
  fontSize: 11.5,
  fontWeight: 700,
  cursor: 'pointer',
};
const inspectorCodeBadge = {
  fontSize: 11,
  fontWeight: 800,
  padding: '3px 8px',
  borderRadius: 5,
  background: 'var(--t-accent)',
  color: '#fff',
};
const inspectorColumns = {
  flex: 1,
  display: 'grid',
  gridTemplateColumns: 'minmax(320px, 430px) 1fr',
  overflow: 'hidden',
};
const inspectorEditCol = {
  padding: '14px 16px',
  overflowY: 'auto',
  borderLeft: '1px solid var(--t-border)',
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
  background: 'var(--t-bg-panel)',
};
const inspectorStagesCol = {
  padding: '14px 18px',
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
  overflow: 'hidden',
  background: 'var(--t-bg-app)',
};
const formSection = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
};
const dimsRow = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))',
  gap: 8,
};
const dimCell = {
  display: 'flex',
  flexDirection: 'column',
  gap: 3,
};
const fieldLabel = {
  fontSize: 11,
  fontWeight: 700,
  color: 'var(--t-text-soft)',
};
const utilityToggleBtn = {
  padding: '4px 9px',
  borderRadius: 6,
  border: '1px solid var(--t-border-strong)',
  fontSize: 11,
  fontWeight: 700,
  cursor: 'pointer',
};
const stageStatsRow = {
  display: 'flex',
  gap: 8,
  flexWrap: 'wrap',
};
const statPill = {
  fontSize: 11.5,
  padding: '4px 10px',
  borderRadius: 6,
  background: 'var(--t-bg-panel)',
  border: '1px solid var(--t-border)',
  color: 'var(--t-text)',
};
const subTabRow = {
  display: 'flex',
  gap: 6,
  flexWrap: 'wrap',
};
const subTabBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  padding: '6px 12px',
  borderRadius: 7,
  border: '1px solid var(--t-border-strong)',
  fontSize: 11.5,
  fontWeight: 700,
  cursor: 'pointer',
};
const stageScrollArea = {
  flex: 1,
  overflowY: 'auto',
  paddingLeft: 4,
};
const stageCard = {
  padding: '10px 12px',
  borderRadius: 9,
  border: '1px solid var(--t-border)',
  background: 'var(--t-bg-panel)',
};
const stageCardHead = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  marginBottom: 6,
};
const stepCircle = {
  width: 22,
  height: 22,
  borderRadius: '50%',
  color: '#fff',
  fontSize: 11.5,
  fontWeight: 800,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
};
const opsList = {
  margin: 0,
  paddingRight: 18,
  fontSize: 11.5,
  lineHeight: 1.65,
  color: 'var(--t-text-soft)',
};
const partChip = {
  fontSize: 10,
  padding: '2px 6px',
  borderRadius: 4,
  background: 'var(--t-bg-app)',
  border: '1px solid var(--t-border)',
  color: 'var(--t-text-mute)',
};
const partRow = {
  padding: '8px 10px',
  borderRadius: 7,
  border: '1px solid var(--t-border)',
  background: 'var(--t-bg-panel)',
};
const routeBadge = {
  fontSize: 9.5,
  padding: '1px 6px',
  borderRadius: 999,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-app)',
  color: 'var(--t-text-soft)',
};

export default DesignLibraryModal;
