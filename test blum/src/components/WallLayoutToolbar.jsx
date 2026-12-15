import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Box,
  CheckCircle2,
  Compass,
  DoorOpen,
  Eraser,
  Eye,
  EyeOff,
  FileCode2,
  Home,
  Layers,
  LayoutGrid,
  Lock,
  Map,
  Package,
  PackageCheck,
  Palette,
  PanelRight,
  PenTool,
  Pencil,
  Plus,
  RotateCw,
  Ruler,
  Scissors,
  ShieldCheck,
  Trash2,
  Unlock,
  Wand2,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  BACKSPLASH_SWATCHES,
  COUNTERTOP_SWATCHES,
  computeKitchenLayout,
  getUnitsOnDisallowedWalls,
} from '../utils/kitchenLayoutEngine';
import {
  DEFAULT_WALL_MOUNT_HEIGHT_MM,
  WALL_BACK_INNER_Y_MM,
  WALL_THICKNESS_MM,
  solveCornerTriangle,
} from '../utils/roomGeometry';
import { roomUtilityScenePos } from '../utils/renderer3dFactory';
import { analyzeUtilityCollisions } from '../utils/utilityCollisionEngine';
import { validateDesign } from '../utils/designValidation';
import { useDoorStore } from '../store/useDoorStore';
import { NumericInput } from './NumericInput';
import { STUDIO_LAYER_DEFS, normalizeStudioLayers } from '../utils/studioLayers';
import { COLUMN_INTEGRATION_MODES } from '../utils/columnIntegrationEngine';
import {
  MULTI_WALL_PRESETS,
  WALL_TURN_PRESETS,
  buildMultiWallPreviewPoints,
} from '../utils/multiWallEngine';

const BOX_UTILITY_KINDS = new Set(['package', 'outlet', 'hood_vent']);

const CANVAS_2D_VIEWS = [
  { id: 'plan', label: 'پلان از بالا' },
  { id: 'elev_back', label: 'دیوار پشت' },
  { id: 'elev_left', label: 'دیوار چپ' },
  { id: 'elev_right', label: 'دیوار راست' },
];

const UTILITY_DRAW_TOOLS = [
  { id: 'gas_pipe', label: 'لوله گاز', color: '#eab308' },
  { id: 'cold_water', label: 'آب سرد', color: '#0ea5e9' },
  { id: 'hot_water', label: 'آب گرم', color: '#ef4444' },
  { id: 'drain', label: 'فاضلاب', color: '#64748b' },
  { id: 'package', label: 'باکس پکیج', color: '#a855f7' },
  { id: 'hood_vent', label: 'خروجی هود', color: '#14b8a6' },
  { id: 'outlet', label: 'پریز برق', color: '#f97316' },
  { id: 'measure', label: 'خط‌کش (D)', color: '#38bdf8' },
];

const EQUAL_QUICK_UTILITY_TYPES = [
  { id: 'gas_pipe', label: 'لوله گاز', isPipe: true, base: { kind: 'gas_pipe', subKind: 'gas_pipe' } },
  { id: 'cold_water', label: 'آب سرد', isPipe: true, base: { kind: 'water_pipe', subKind: 'cold_water' } },
  { id: 'hot_water', label: 'آب گرم', isPipe: true, base: { kind: 'water_pipe', subKind: 'hot_water' } },
  { id: 'drain', label: 'فاضلاب', isPipe: true, base: { kind: 'drain', subKind: 'drain_pipe' } },
  { id: 'package', label: 'باکس پکیج', isPipe: false, base: { kind: 'package', subKind: 'package_boiler' } },
  { id: 'hood_vent', label: 'خروجی هود', isPipe: false, base: { kind: 'hood_vent' } },
  { id: 'outlet', label: 'پریز برق', isPipe: false, base: { kind: 'outlet' } },
];

const UTILITY_KIND_LABELS = {
  gas_pipe: 'لوله گاز',
  water_pipe: 'لوله آب',
  cold_water: 'آب سرد',
  hot_water: 'آب گرم',
  drain: 'فاضلاب',
  package: 'پکیج دیواری',
  hood_vent: 'خروجی هود',
  outlet: 'پریز برق',
};

const UTILITY_RUN_MODES = [
  { id: 'drawn_path_3d', label: 'مسیر آزاد سه‌بعدی (X,Y,Z)' },
  { id: 'drawn_path', label: 'مسیر ترسیمی آزاد' },
  { id: 'vertical_full', label: 'سرتاسری عمودی' },
  { id: 'vertical_segment', label: 'قطعه عمودی' },
  { id: 'horizontal_full', label: 'سرتاسری افقی' },
  { id: 'horizontal_segment', label: 'قطعه افقی' },
  { id: 'point', label: 'نقطه‌ای' },
];

const UTILITY_COLLISION_POLICIES = [
  { id: 'split_filler', label: 'فاصله بین دو یونیت + فیلر + برش صفحه' },
  { id: 'back_notch', label: 'پخ پشت بدنه (نمای جفت بدون درز)' },
  { id: 'through_cabinet', label: 'عبور داخلی + برش CNC' },
];

const PARALLAX_STAGES = [
  { id: 'walls', label: '۱. دیوار', tooltip: 'لایه‌بندی مرحله ۱: دیوار و ستون', inspect: 'room', Icon: Home },
  { id: 'utilities', label: '۲. تأسیسات', tooltip: 'لایه‌بندی مرحله ۲: تأسیسات و لوله‌ها', inspect: 'room', Icon: Wrench },
  { id: 'units', label: '۳. یونیت', tooltip: 'لایه‌بندی مرحله ۳: یونیت‌ها', inspect: 'selection', Icon: Box },
  { id: 'all', label: 'نمای کامل', tooltip: 'لایه‌بندی: نمایش همه لایه‌ها', inspect: null, Icon: Layers },
];

function buildHorizontalEdgePatch(ut, pos, mode, targetMm) {
  const val = Math.max(0, Math.round(Number(targetMm) || 0));
  const span = Math.max(1, pos.wallSpanMm || 4200);
  const isBox = BOX_UTILITY_KINDS.has(ut.kind);

  if (pos.runMode === 'drawn_path' && pos.pathPoints.length > 0) {
    const minOff = pos.pathPoints.reduce((m, p) => Math.min(m, p.offsetMm), Infinity);
    const maxOff = pos.pathPoints.reduce((m, p) => Math.max(m, p.offsetMm), -Infinity);
    const rawDelta = mode === 'left' ? val - pos.leftFromCornerMm : pos.rightToCornerMm - val;
    const clampedDelta = Math.max(-minOff, Math.min(span - maxOff, rawDelta));
    return {
      points: pos.pathPoints.map((p) => ({ ...p, offsetMm: Math.round(p.offsetMm + clampedDelta) })),
      offsetMm: Math.round(Math.max(0, Math.min(span, pos.offsetMm + clampedDelta))),
    };
  }

  if (pos.runMode === 'horizontal_full') {
    if (mode === 'left') {
      const start = Math.min(span, val);
      return { runMode: 'horizontal_segment', offsetMm: start, endOffsetMm: span };
    }
    const end = Math.max(0, span - val);
    return { runMode: 'horizontal_segment', offsetMm: 0, endOffsetMm: end };
  }

  if (pos.runMode === 'horizontal_segment') {
    const segLen = Math.max(1, pos.endOffsetMm - pos.startOffsetMm);
    const start =
      mode === 'left'
        ? Math.max(0, Math.min(span - segLen, val))
        : Math.max(0, Math.min(span - segLen, span - val - segLen));
    return { offsetMm: Math.round(start), endOffsetMm: Math.round(start + segLen) };
  }

  const halfW = (isBox ? pos.widthMm : pos.diameterMm) / 2;
  const minCenter = Math.min(halfW, span / 2);
  const maxCenter = Math.max(minCenter, span - halfW);
  const nextCenter =
    mode === 'left'
      ? Math.max(minCenter, Math.min(maxCenter, val + halfW))
      : Math.max(minCenter, Math.min(maxCenter, span - val - halfW));
  return { offsetMm: Math.round(nextCenter) };
}

function buildVerticalEdgePatch(ut, pos, mode, targetMm) {
  const val = Math.max(0, Math.round(Number(targetMm) || 0));
  const ceiling = Math.max(100, pos.ceilingMm || 2800);
  const itemH = Math.max(1, pos.heightMm || 1);
  const targetBottom =
    mode === 'bottom'
      ? Math.max(0, Math.min(ceiling - itemH, val))
      : Math.max(0, Math.min(ceiling - itemH, ceiling - val - itemH));

  if (pos.runMode === 'drawn_path' && pos.pathPoints.length > 0) {
    const minElev = pos.pathPoints.reduce((m, p) => Math.min(m, p.elevationMm), Infinity);
    const maxElev = pos.pathPoints.reduce((m, p) => Math.max(m, p.elevationMm), -Infinity);
    const rawDelta = mode === 'bottom' ? val - pos.bottomFromFloorMm : pos.topToCeilingMm - val;
    const clampedDelta = Math.max(-minElev, Math.min(ceiling - maxElev, rawDelta));
    return {
      points: pos.pathPoints.map((p) => ({ ...p, elevationMm: Math.round(p.elevationMm + clampedDelta) })),
      elevationMm: Math.round(Math.max(0, Math.min(ceiling, pos.elevationMm + clampedDelta))),
    };
  }

  if (pos.runMode === 'vertical_full') {
    if (mode === 'bottom') {
      const start = Math.min(ceiling - 1, val);
      return { runMode: 'vertical_segment', startElevationMm: start, endElevationMm: ceiling, elevationMm: start };
    }
    const end = Math.max(1, ceiling - val);
    return { runMode: 'vertical_segment', startElevationMm: 0, endElevationMm: end, elevationMm: 0 };
  }

  if (pos.runMode === 'vertical_segment') {
    const segH = Math.max(1, pos.topMm - pos.bottomMm);
    const start = Math.max(0, Math.min(ceiling - segH, Math.round(targetBottom)));
    return { startElevationMm: start, endElevationMm: Math.round(start + segH), elevationMm: start };
  }

  if (pos.runMode === 'horizontal_full' || pos.runMode === 'horizontal_segment') {
    const halfD = pos.diameterMm / 2;
    const nextElev =
      mode === 'bottom'
        ? Math.max(halfD, Math.min(ceiling - halfD, val + halfD))
        : Math.max(halfD, Math.min(ceiling - halfD, ceiling - val - halfD));
    return { elevationMm: Math.round(nextElev) };
  }

  return { elevationMm: Math.round(targetBottom) };
}

/**
 * نوار ساده و تک‌ردیفه بالای بوم طراحی آشپزخانه (۴۴px):
 *   - پلان ۲D / اتوکد / نمای ۳D + نوار لایه‌بندی (نمایش/مخفی و قفل ۷ لایه) + ایکس‌ری
 *   - اتاق و تأسیسات + سطوح + ابزارهای ۲۰گانه + باز کردن درب‌ها
 *   - بازرسی، سبد و ثبت کل آشپزخانه
 */
function WallSliderNumberRow({
  label,
  value,
  min,
  max,
  sliderMax,
  step = 10,
  presets = [],
  onChange,
}) {
  const numericVal = Math.round(Number(value) || min);
  const clampedSlider = Math.min(sliderMax ?? max, Math.max(min, numericVal));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={popRow}>
        <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--t-text-mute)' }}>{label}</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <NumericInput
            min={min}
            max={max}
            step={1}
            value={numericVal}
            onChange={onChange}
            style={{ ...tinySelect, width: 76, textAlign: 'center', fontWeight: 700 }}
          />
          <span style={{ fontSize: 10, color: 'var(--t-text-faint)' }}>mm</span>
        </div>
      </div>
      {presets.length > 0 && (
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {presets.map((p) => (
            <button
              key={p.val}
              type="button"
              onClick={() => onChange(p.val)}
              style={{
                ...miniChip,
                padding: '2px 7px',
                fontSize: 10,
                background: numericVal === p.val ? 'var(--t-accent)' : 'var(--t-bg-panel)',
                color: numericVal === p.val ? '#fff' : 'var(--t-text-mute)',
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
      )}
      <input
        type="range"
        min={min}
        max={sliderMax ?? max}
        step={step}
        value={clampedSlider}
        onChange={(e) => onChange(+e.target.value)}
        style={{ width: '100%', accentColor: 'var(--t-accent)' }}
      />
    </div>
  );
}

export function WallLayoutToolbar({
  wallUnits = [],
  orderCount = 0,
  isOrderOpen,
  onToggleOrderDrawer,
  onSyncKitchenToOrder,
  wallViewMode = '2d',
  onWallViewModeChange,
  wallOpenAngle,
  onToggleOpenDoors,
  importedBlueprint,
  onOpenImportedBlueprint,
  onOpenValidation,
  onOpenDesignLibrary,
  inspectorSection = 'selection',
  inspectorOpen = true,
  onInspect,
  onToggleInspector,
  onOpenCabinetTools,
}) {
  const {
    roomConfig,
    cadDraftMode,
    setCadDraftMode,
    orderList,
    parallaxStage = 'all',
    parallaxLayers,
    studioLayers,
    setParallaxStage,
    toggleParallaxLayer,
    toggleStudioLayerVisible,
    toggleStudioLayerLocked,
  } = useDoorStore();
  const [syncedNotice, setSyncedNotice] = useState(false);
  const [layersPopoverOpen, setLayersPopoverOpen] = useState(false);
  const timeout = useRef(null);
  const layersPopoverRef = useRef(null);
  useEffect(() => () => clearTimeout(timeout.current), []);
  useEffect(() => {
    if (!layersPopoverOpen) return undefined;
    const onOutside = (e) => {
      if (layersPopoverRef.current && !layersPopoverRef.current.contains(e.target)) {
        setLayersPopoverOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setLayersPopoverOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [layersPopoverOpen]);
  const normalizedLayers = normalizeStudioLayers(studioLayers);

  const summary = useMemo(
    () => validateDesign({ wallUnits, room: roomConfig, orderList }).summary,
    [wallUnits, roomConfig, orderList],
  );
  const view = wallViewMode === '3d' ? '3d' : cadDraftMode ? 'cad' : '2d';

  function switchView(id) {
    setCadDraftMode(id === 'cad');
    onWallViewModeChange?.(id === '3d' ? '3d' : '2d');
    onInspect?.('selection', false);
  }

  function handleParallaxSelect(stage) {
    setParallaxStage?.(stage.id);
    if (stage.inspect) {
      onInspect?.(stage.inspect, true);
    }
  }

  function sync() {
    onSyncKitchenToOrder?.();
    setSyncedNotice(true);
    clearTimeout(timeout.current);
    timeout.current = setTimeout(() => setSyncedNotice(false), 2200);
  }

  const issueCount = summary.blockers + summary.warnings;
  const xrayActive = Boolean(parallaxLayers?.xrayUnits);

  return (
    <div
      className="studio-mode-bar"
      style={{ minHeight: 44, flexWrap: 'wrap' }}
      dir="rtl"
      role="toolbar"
      aria-label="حالت طراحی"
    >
      <button
        type="button"
        onClick={onToggleInspector}
        aria-label="باز و بسته کردن مشخصات"
        aria-expanded={inspectorOpen}
        title="باز و بسته کردن پنل مشخصات"
        data-tooltip="باز و بسته کردن پنل مشخصات"
      >
        <PanelRight size={15} />
      </button>

      <div className="studio-segment">
        {[
          { id: '2d', label: 'پلان ۲D', tooltip: 'نمای دوبعدی پلان آشپزخانه', Icon: Map },
          { id: 'cad', label: 'اتوکد', tooltip: 'محیط ترسیم اتوکد ۲D', Icon: PenTool },
          { id: '3d', label: 'نمای ۳D', tooltip: 'نمای زنده سه‌بعدی ۳D', Icon: Box },
        ].map(({ id, label, tooltip, Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={view === id}
            title={tooltip}
            data-tooltip={tooltip}
            onClick={() => switchView(id)}
          >
            <Icon size={13} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      <div
        className="studio-segment studio-toolbar-parallax"
        role="group"
        aria-label="لایه‌بندی استودیو"
        title="مراحل لایه‌بندی: دیوار ← تأسیسات ← یونیت"
      >
        <span className="studio-fs-hide" style={parallaxPrefix}>لایه‌بندی:</span>
        {PARALLAX_STAGES.map((stage) => {
          const StageIcon = stage.Icon || Layers;
          return (
            <button
              key={stage.id}
              type="button"
              aria-pressed={parallaxStage === stage.id}
              title={stage.tooltip}
              data-tooltip={stage.tooltip}
              onClick={() => handleParallaxSelect(stage)}
            >
              <StageIcon size={13} />
              <span>{stage.label}</span>
            </button>
          );
        })}
      </div>

      <div ref={layersPopoverRef} style={{ position: 'relative' }}>
        <button
          type="button"
          className="studio-mode-btn"
          aria-expanded={layersPopoverOpen}
          aria-label="مدیریت لایه‌بندی (نمایش و قفل)"
          title="کنترل نمایش/مخفی و قفل ۷ لایه"
          data-tooltip="مدیریت لایه‌ها (نمایش و قفل)"
          onClick={() => setLayersPopoverOpen((v) => !v)}
        >
          <Layers size={14} />
          <span>لایه‌ها</span>
        </button>
        {layersPopoverOpen && (
          <div
            role="region"
            aria-label="پنل کنترل لایه‌بندی"
            style={{
              position: 'absolute',
              top: 'calc(100% + 6px)',
              right: 0,
              width: 268,
              zIndex: 600,
              background: 'var(--t-bg-panel)',
              border: '1px solid var(--t-border-strong)',
              borderRadius: 12,
              padding: 10,
              boxShadow: '0 14px 32px rgba(0,0,0,0.28)',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--t-text)', borderBottom: '1px solid var(--t-border-soft)', paddingBottom: 6 }}>
              لایه‌بندی (مخفی/نمایش و قفل)
            </div>
            {STUDIO_LAYER_DEFS.map((def) => {
              const st = normalizedLayers[def.key];
              return (
                <div
                  key={def.key}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '4px 6px',
                    borderRadius: 7,
                    background: st.visible ? 'var(--t-bg-soft)' : 'transparent',
                    opacity: st.visible ? 1 : 0.55,
                  }}
                >
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--t-text)' }}>{def.labelFa}</span>
                  <div style={{ display: 'inline-flex', gap: 4 }}>
                    <button
                      type="button"
                      aria-label={`${st.visible ? 'مخفی کردن' : 'نمایش'} لایه ${def.labelFa}`}
                      title={st.visible ? 'مخفی کردن لایه' : 'نمایش لایه'}
                      onClick={() => toggleStudioLayerVisible?.(def.key)}
                      style={{
                        padding: '3px 6px',
                        borderRadius: 6,
                        border: '1px solid var(--t-border)',
                        background: st.visible ? 'var(--t-accent)' : 'transparent',
                        color: st.visible ? '#fff' : 'var(--t-text-mute)',
                        cursor: 'pointer',
                      }}
                    >
                      {st.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                    </button>
                    <button
                      type="button"
                      aria-label={`${st.locked ? 'باز کردن قفل' : 'قفل کردن'} لایه ${def.labelFa}`}
                      title={st.locked ? 'باز کردن قفل لایه' : 'قفل کردن لایه'}
                      onClick={() => toggleStudioLayerLocked?.(def.key)}
                      style={{
                        padding: '3px 6px',
                        borderRadius: 6,
                        border: '1px solid var(--t-border)',
                        background: st.locked ? '#d97706' : 'transparent',
                        color: st.locked ? '#fff' : 'var(--t-text-mute)',
                        cursor: 'pointer',
                      }}
                    >
                      {st.locked ? <Lock size={13} /> : <Unlock size={13} />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <button
        type="button"
        aria-pressed={xrayActive}
        onClick={() => toggleParallaxLayer?.('xrayUnits')}
        title="نمای شفاف (X-Ray) کابینت‌ها برای دیدن لوله‌ها و تأسیسات پشت بدنه"
        data-tooltip="نمای شفاف ایکس‌ری (دیدن لوله‌های پشت کابینت)"
        aria-label="حالت شفاف ایکس‌ری کابینت‌ها"
      >
        <Eye size={14} />
        <span>ایکس‌ری</span>
      </button>

      {typeof onOpenCabinetTools === 'function' && (
        <button
          type="button"
          onClick={onOpenCabinetTools}
          title="جعبه ابزار ۲۰گانه طراحی کابینت"
          data-tooltip="جعبه ابزار ۲۰گانه طراحی کابینت"
          aria-label="ابزارهای طراحی کابینت"
        >
          <Wrench size={14} />
          <span>ابزارها</span>
        </button>
      )}

      <button
        type="button"
        aria-pressed={inspectorOpen && inspectorSection === 'room'}
        onClick={() => onInspect?.('room')}
        title="اتاق، دیوار، ستون، بازشو، تأسیسات و قناسی"
        data-tooltip="اتاق، دیوارهای چندزاویه و تأسیسات"
      >
        <Home size={14} />
        <span>اتاق و تأسیسات</span>
      </button>

      <button
        type="button"
        aria-pressed={inspectorOpen && inspectorSection === 'surface'}
        onClick={() => onInspect?.('surface')}
        title="صفحه، بین‌کابینتی، پاخور و تاج"
        data-tooltip="تنظیمات سطوح (صفحه، بین‌کابینتی، پاخور، تاج)"
      >
        <Palette size={14} />
        <span>سطوح</span>
      </button>

      {view === '3d' && (
        <button
          type="button"
          aria-pressed={wallOpenAngle > 0}
          onClick={onToggleOpenDoors}
          title="باز و بسته کردن درب‌ها در ۳D"
          data-tooltip="باز و بسته کردن درب‌ها در نمای ۳D"
        >
          <DoorOpen size={14} />
          <span>درب‌ها</span>
        </button>
      )}

      {typeof onOpenDesignLibrary === 'function' && (
        <button
          type="button"
          onClick={onOpenDesignLibrary}
          title="طرح‌های آماده"
          data-tooltip="کتابخانه طرح‌های آماده"
        >
          <BookOpen size={14} />
          <span>طرح‌های آماده</span>
        </button>
      )}

      {importedBlueprint && (
        <button
          type="button"
          onClick={onOpenImportedBlueprint}
          title={importedBlueprint.fileName}
          data-tooltip={`نقشه واردشده: ${importedBlueprint.fileName}`}
        >
          <FileCode2 size={14} />
          <span>نقشه</span>
        </button>
      )}

      <i className="studio-spacer studio-fs-hide" />

      <button
        type="button"
        className="studio-toolbar-validation"
        onClick={onOpenValidation}
        aria-label={`بازرسی طراحی، ${issueCount} مورد`}
        title="بازرسی خطاها و هشدارهای طراحی"
        data-tooltip={`بازرسی طراحی (${issueCount} مورد)`}
      >
        <ShieldCheck size={14} />
        <span>بازرسی</span>
        {Boolean(issueCount) && <b>{issueCount}</b>}
      </button>

      <button
        type="button"
        className="studio-toolbar-cart"
        onClick={onToggleOrderDrawer}
        aria-pressed={isOrderOpen}
        title="سبد پروژه"
        data-tooltip={`سبد سفارش پروژه (${orderCount})`}
      >
        <Package size={14} />
        <span>سبد ({orderCount})</span>
      </button>

      <button
        type="button"
        className="studio-primary studio-toolbar-commit"
        onClick={sync}
        aria-label="ثبت کل آشپزخانه در سفارش"
        title="ثبت کل آشپزخانه در سبد سفارش"
        data-tooltip="ثبت و همگام‌سازی کل آشپزخانه در سفارش"
      >
        <PackageCheck size={14} />
        <span>{syncedNotice ? 'ثبت شد' : 'ثبت در سفارش'}</span>
      </button>
    </div>
  );
}

function RoomUtilitiesSection({
  roomConfig,
  wallUnits,
  highlighted,
  canvas2dView,
  setCanvas2dView,
  activeUtilityDrawTool,
  setActiveUtilityDrawTool,
  addRoomUtility,
  updateRoomUtility,
  removeRoomUtility,
  clearUtilityDims,
  applyRoomUtilityPolicies,
}) {
  const [quickTypeId, setQuickTypeId] = useState('cold_water');
  const [islandUtilKind, setIslandUtilKind] = useState('cold_water');
  const [islandUtilZ, setIslandUtilZ] = useState(550);
  const [policyFeedback, setPolicyFeedback] = useState('');

  const layout = useMemo(
    () => computeKitchenLayout(wallUnits || [], roomConfig),
    [wallUnits, roomConfig],
  );
  const ceilingMm = Math.max(1800, Number(roomConfig.ceilingHeightMm) || 2800);
  const hasLeftWall = Boolean(layout?.wallGeometry?.left);
  const hasRightWall = Boolean(layout?.wallGeometry?.right);
  const utilities = useMemo(
    () => (Array.isArray(roomConfig.utilities) ? roomConfig.utilities : []),
    [roomConfig.utilities],
  );
  const utilityDims = useMemo(
    () => (Array.isArray(roomConfig.utilityDims) ? roomConfig.utilityDims : []),
    [roomConfig.utilityDims],
  );

  const utilityHits = useMemo(() => {
    if (utilities.length === 0) return [];
    return analyzeUtilityCollisions(layout, wallUnits || []);
  }, [utilities.length, layout, wallUnits]);

  const trappedValveCount = utilityHits.filter((h) => h.trappedGasValve).length;
  const quickSpec = EQUAL_QUICK_UTILITY_TYPES.find((t) => t.id === quickTypeId) || EQUAL_QUICK_UTILITY_TYPES[0];
  const defaultWallSide =
    canvas2dView === 'elev_left' && hasLeftWall
      ? 'left'
      : canvas2dView === 'elev_right' && hasRightWall
        ? 'right'
        : 'back';

  const handleToggleDrawTool = (toolId) => {
    const next = activeUtilityDrawTool === toolId ? null : toolId;
    setActiveUtilityDrawTool?.(next);
  };

  const handleQuickInsert = (runMode = 'point') => {
    const payload = {
      ...quickSpec.base,
      wallSide: defaultWallSide,
      ...(quickSpec.isPipe ? { runMode } : {}),
    };
    addRoomUtility?.(payload);
    setPolicyFeedback('');
  };

  const handleApplyPolicies = () => {
    const res = applyRoomUtilityPolicies?.();
    const count = Number(res?.appliedCount) || 0;
    if (count > 0) {
      setPolicyFeedback(`حریم و برش روی ${count} مورد اعمال شد (قابل بازگشت با Ctrl+Z).`);
    } else {
      setPolicyFeedback('همهٔ حریم‌ها و برش‌های تأسیسات از قبل تنظیم هستند.');
    }
  };

  return (
    <div style={highlighted ? highlightedSectionBox : sectionDivider}>
      <div style={sectionHeaderRow}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 700, color: 'var(--t-text)' }}>
          <Wrench size={13} color="var(--t-accent-light)" />
          تأسیسات اتاق ({utilities.length})
        </span>
        {utilityDims.length > 0 && (
          <button
            type="button"
            onClick={() => clearUtilityDims?.()}
            style={clearDimsBtn}
            title="پاک‌کردن خط‌کش‌های پین‌شده روی بوم"
          >
            <Eraser size={11} />
            <span>پاک‌کردن خط‌کش‌ها ({utilityDims.length})</span>
          </button>
        )}
      </div>

      {/* نمای بوم ۲D (پلان بالا یا نمای روبه‌رو هر دیوار) */}
      <div style={subPanelBox}>
        <div style={subPanelTitle}>
          <LayoutGrid size={12} color="var(--t-accent-light)" />
          <span>نمای بوم ۲D</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 4 }}>
          {CANVAS_2D_VIEWS.map((v) => {
            const disabled =
              (v.id === 'elev_left' && !hasLeftWall) ||
              (v.id === 'elev_right' && !hasRightWall);
            const active = canvas2dView === v.id;
            return (
              <button
                key={v.id}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                onClick={() => setCanvas2dView?.(v.id)}
                style={{
                  ...miniChip,
                  padding: '4px 6px',
                  fontSize: 10.5,
                  background: active ? 'var(--t-accent)' : 'var(--t-bg-deep)',
                  borderColor: active ? 'var(--t-accent)' : 'var(--t-border)',
                  color: active ? '#fff' : 'var(--t-text-soft)',
                  opacity: disabled ? 0.4 : 1,
                  cursor: disabled ? 'not-allowed' : 'pointer',
                }}
              >
                {v.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* رسم مستقیم روی بوم — ابزارهای برابر برای همه تأسیسات و خط‌کش */}
      <div style={subPanelBox}>
        <div style={{ ...subPanelTitle, justifyContent: 'space-between' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Pencil size={12} color="var(--t-accent-light)" />
            <span>رسم مستقیم روی بوم</span>
          </span>
          {activeUtilityDrawTool && (
            <button
              type="button"
              onClick={() => setActiveUtilityDrawTool?.(null)}
              style={cancelDrawBtn}
            >
              لغو رسم
            </button>
          )}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 4 }}>
          {UTILITY_DRAW_TOOLS.map((tool) => {
            const active = activeUtilityDrawTool === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleToggleDrawTool(tool.id)}
                style={{
                  ...drawToolBtn,
                  borderColor: active ? tool.color : 'var(--t-border)',
                  background: active ? 'rgba(2, 132, 199, 0.18)' : 'var(--t-bg-deep)',
                  color: active ? 'var(--t-text)' : 'var(--t-text-soft)',
                }}
              >
                {tool.id === 'measure' ? (
                  <Ruler size={12} color={tool.color} />
                ) : (
                  <span style={{ ...toolColorDot, background: tool.color }} />
                )}
                <span>{tool.label}</span>
              </button>
            );
          })}
        </div>
        {activeUtilityDrawTool && (
          <div style={{ fontSize: 10, color: 'var(--t-accent-light)', lineHeight: 1.5, marginTop: 4 }}>
            {activeUtilityDrawTool === 'measure'
              ? 'روی دو نقطه در بوم کلیک کنید تا اندازه دقیق میلی‌متری پین شود (Esc برای لغو).'
              : BOX_UTILITY_KINDS.has(activeUtilityDrawTool)
                ? 'روی بوم بکشید یا کلیک کنید تا باکس در محل دقیق ثبت شود؛ برای ارتفاع دقیق می‌توانید نمای دیوار را باز کنید.'
                : 'روی بوم نقطه به نقطه کلیک کنید (کلیک‌راست یا Enter برای پایان مسیر لوله؛ قابل رسم در پلان و نمای دیوار).'}
          </div>
        )}
      </div>

      {/* درج سریع برابر برای همه انواع تأسیسات */}
      <div style={subPanelBox}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <select
            aria-label="نوع تأسیسات برای درج سریع"
            value={quickTypeId}
            onChange={(e) => setQuickTypeId(e.target.value)}
            style={{ ...tinySelect, flex: 1 }}
          >
            {EQUAL_QUICK_UTILITY_TYPES.map((t) => (
              <option key={t.id} value={t.id}>{t.label}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => handleQuickInsert('point')}
            style={addSmallBtn}
            title="درج سریع نقطه‌ای روی دیوار فعال"
          >
            <Plus size={12} /> درج سریع
          </button>
        </div>
        {quickSpec.isPipe && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, marginTop: 4 }}>
            <button
              type="button"
              onClick={() => handleQuickInsert('vertical_full')}
              style={spanQuickBtn}
            >
              + سرتاسری عمودی
            </button>
            <button
              type="button"
              onClick={() => handleQuickInsert('horizontal_full')}
              style={spanQuickBtn}
            >
              + سرتاسری افقی
            </button>
          </div>
        )}
      </div>

      {/* + تأسیسات داخل جزیره (از کف به داخل جزیره با ارتفاع Z دلخواه) */}
      <div className="hig-card" style={{ ...subPanelBox, borderColor: 'rgba(14, 165, 233, 0.35)' }}>
        <div style={{ ...subPanelTitle, justifyContent: 'space-between' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--t-text)' }}>
            <Zap size={12} color="var(--t-accent-light)" />
            <span>تأسیسات داخل جزیره (عبور از کف)</span>
          </span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 5, alignItems: 'center', marginBottom: 6 }}>
          <select
            aria-label="نوع تأسیسات داخل جزیره"
            value={islandUtilKind}
            onChange={(e) => setIslandUtilKind(e.target.value)}
            style={tinySelect}
          >
            <option value="cold_water">لوله آب سرد (داخل جزیره)</option>
            <option value="hot_water">لوله آب گرم (داخل جزیره)</option>
            <option value="drain">لوله فاضلاب کف جزیره</option>
            <option value="gas_pipe">لوله گاز داخل جزیره</option>
            <option value="outlet">پریز برق داخل جزیره</option>
          </select>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
            <span style={{ fontSize: 10.5, color: 'var(--t-text-mute)' }}>ارتفاع Z:</span>
            <NumericInput
              min={100}
              max={1200}
              step={50}
              value={islandUtilZ}
              onChange={setIslandUtilZ}
              style={{ ...tinySelect, width: 62, textAlign: 'center' }}
              title="ارتفاع Z خروج از کف داخل جزیره (میلی‌متر)"
            />
          </div>
        </div>
        <button
          type="button"
          className="studio-btn-primary"
          style={{ width: '100%', justifyContent: 'center', padding: '6px 10px', fontSize: 11.5 }}
          onClick={() => {
            const kindMap = {
              cold_water: { kind: 'water_pipe', subKind: 'cold_water' },
              hot_water: { kind: 'water_pipe', subKind: 'hot_water' },
              drain: { kind: 'drain', subKind: 'drain_pipe' },
              gas_pipe: { kind: 'gas_pipe', subKind: 'gas_pipe' },
              outlet: { kind: 'outlet', subKind: 'outlet' },
            };
            const picked = kindMap[islandUtilKind] || kindMap.cold_water;
            useDoorStore.getState().addIslandUtility?.({
              ...picked,
              elevationMm: islandUtilZ,
            });
            setPolicyFeedback(`تأسیسات ${UTILITY_KIND_LABELS[islandUtilKind] || picked.kind} از کف داخل جزیره با ارتفاع ${Math.round(islandUtilZ)}mm ثبت شد.`);
          }}
        >
          <Plus size={13} />
          <span>+ تأسیسات داخل جزیره</span>
        </button>
      </div>

      {/* بنر زنده برخورد تأسیسات با یونیت‌ها + اعمال خودکار سیاست */}
      {utilities.length > 0 && (
        <div
          style={
            trappedValveCount > 0
              ? collisionBannerDanger
              : utilityHits.length > 0
                ? collisionBannerWarn
                : collisionBannerOk
          }
          role="status"
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 700 }}>
            {utilityHits.length > 0 ? <AlertTriangle size={13} /> : <CheckCircle2 size={13} />}
            <span>
              {trappedValveCount > 0
                ? `${trappedValveCount} شیر گاز پشت کشو/فر گیر کرده است (${utilityHits.length} برخورد)`
                : utilityHits.length > 0
                  ? `${utilityHits.length} برخورد تأسیسات با یونیت‌ها شناسایی شد`
                  : 'تأسیسات بدون برخورد با یونیت‌ها هستند'}
            </span>
          </div>

          {utilityHits.length > 0 && (
            <div style={{ fontSize: 10, color: 'var(--t-text-soft)', lineHeight: 1.5 }}>
              {utilityHits.slice(0, 3).map((h, i) => (
                <div key={`${h.utilityId}_${h.hitType}_${i}`}>
                  • {h.label}: {h.trappedGasValve
                    ? 'شیر دسترسی مسدود — یونیت کشودار را جابه‌جا کنید'
                    : h.hitType === 'between_units'
                      ? `درز بین دو یونیت (نیاز ${h.requiredGapMm}mm)`
                      : `عبور از بدنه یونیت (برش ${h.cutoutWidthMm}×${h.cutoutDepthMm}mm)`}
                </div>
              ))}
            </div>
          )}

          <button type="button" onClick={handleApplyPolicies} style={applyPolicyBtn}>
            <Wand2 size={13} />
            <span>اعمال خودکار حریم و برش روی یونیت‌ها</span>
          </button>

          {policyFeedback && (
            <div style={{ fontSize: 10, color: 'var(--t-text-soft)', fontWeight: 600 }}>
              {policyFeedback}
            </div>
          )}
        </div>
      )}

      {/* فهرست و کنترل‌های ابعادی دوطرفه هر تأسیسات */}
      {utilities.length === 0 ? (
        <div style={{ fontSize: 10.5, color: 'var(--t-text-faint)' }}>
          یک ابزار رسم مستقیم بالا را انتخاب کنید یا از درج سریع استفاده کنید تا روی ۲D و ۳D هم‌زمان ثبت شود.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {utilities.map((ut, idx) => {
            const pos = roomUtilityScenePos(ut, layout);
            const isFloor = ut.wallSide === 'floor';
            const isBox = BOX_UTILITY_KINDS.has(ut.kind);
            const runMode = pos?.runMode || ut.runMode || 'point';
            const diameterMm = Math.round(pos?.diameterMm ?? (Number(ut.diameterMm ?? ut.sizeMm) || 25));
            const boxWidthMm = Math.round(pos?.widthMm ?? (Number(ut.widthMm ?? ut.sizeMm) || 420));
            const boxHeightMm = Math.round(pos?.heightMm ?? (Number(ut.heightMm) || 720));
            const depthFromWallMm = Math.round(pos?.depthFromWallMm ?? (Number(ut.depthFromWallMm ?? ut.depthMm) || 50));
            const clearanceMm = Math.round(pos?.clearanceMm ?? (Number.isFinite(Number(ut.clearanceMm)) ? Number(ut.clearanceMm) : 15));
            const policy = pos?.collisionPolicy || ut.collisionPolicy || (ut.kind === 'gas_pipe' ? 'split_filler' : 'back_notch');
            const totalLenDisplay = pos
              ? Number((pos.totalLengthMm > 0 ? pos.totalLengthMm : pos.runLengthMm).toFixed(1))
              : 0;
            const utHit = utilityHits.find((h) => h.utilityId === ut.id);
            const fallbackLabel = UTILITY_KIND_LABELS[ut.subKind] || UTILITY_KIND_LABELS[ut.kind] || 'تأسیسات';
            const canViewWallElev =
              !isFloor &&
              (ut.wallSide === 'back' ||
                (ut.wallSide === 'left' && hasLeftWall) ||
                (ut.wallSide === 'right' && hasRightWall));

            return (
              <div
                key={ut.id}
                style={{
                  ...openingRow,
                  flexDirection: 'column',
                  alignItems: 'stretch',
                  gap: 6,
                  borderColor: utHit?.trappedGasValve
                    ? 'var(--t-danger)'
                    : utHit
                      ? 'var(--t-warning)'
                      : 'var(--t-border)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--t-text)' }}>
                    {ut.label || `${fallbackLabel} ${idx + 1}`}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <select
                      aria-label="دیوار محل تأسیسات"
                      value={ut.wallSide || 'back'}
                      onChange={(e) => updateRoomUtility?.(ut.id, { wallSide: e.target.value })}
                      style={tinySelect}
                    >
                      <option value="back">دیوار پشت</option>
                      <option value="left">دیوار چپ</option>
                      <option value="right">دیوار راست</option>
                      <option value="floor">کف</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => removeRoomUtility?.(ut.id)}
                      style={{ ...stepTinyBtn, color: 'var(--t-danger-light)' }}
                      title="حذف تأسیسات"
                      aria-label="حذف تأسیسات"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>

                {/* دکمه پرش به نمای روبه‌روی همین دیوار */}
                {canViewWallElev && (
                  <button
                    type="button"
                    onClick={() => setCanvas2dView?.(`elev_${ut.wallSide || 'back'}`)}
                    style={elevJumpBtn}
                  >
                    <Eye size={11} />
                    <span>مشاهده روی نمای این دیوار</span>
                  </button>
                )}

                {/* ابعاد موقعیت دوطرفه (از کنج چپ، تا انتهای دیوار، از کف، تا سقف) */}
                {!isFloor && pos ? (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 4 }}>
                    <label style={miniFieldLabel}>
                      <span>فاصله از کنج چپ (mm)</span>
                      <NumericInput
                        min={0}
                        max={Math.round(pos.wallSpanMm || 25000)}
                        step={10}
                        value={Math.round(pos.leftFromCornerMm)}
                        onChange={(val) => updateRoomUtility?.(ut.id, buildHorizontalEdgePatch(ut, pos, 'left', val))}
                        style={{ ...tinySelect, width: '100%', textAlign: 'center' }}
                      />
                    </label>
                    <label style={miniFieldLabel}>
                      <span>فاصله تا انتهای دیوار (mm)</span>
                      <NumericInput
                        min={0}
                        max={Math.round(pos.wallSpanMm || 25000)}
                        step={10}
                        value={Math.round(pos.rightToCornerMm)}
                        onChange={(val) => updateRoomUtility?.(ut.id, buildHorizontalEdgePatch(ut, pos, 'right', val))}
                        style={{ ...tinySelect, width: '100%', textAlign: 'center' }}
                      />
                    </label>
                    <label style={miniFieldLabel}>
                      <span>ارتفاع از کف (mm)</span>
                      <NumericInput
                        min={0}
                        max={ceilingMm}
                        step={10}
                        value={Math.round(pos.bottomFromFloorMm)}
                        onChange={(val) => updateRoomUtility?.(ut.id, buildVerticalEdgePatch(ut, pos, 'bottom', val))}
                        style={{ ...tinySelect, width: '100%', textAlign: 'center' }}
                      />
                    </label>
                    <label style={miniFieldLabel}>
                      <span>فاصله تا سقف (mm)</span>
                      <NumericInput
                        min={0}
                        max={ceilingMm}
                        step={10}
                        value={Math.round(pos.topToCeilingMm)}
                        onChange={(val) => updateRoomUtility?.(ut.id, buildVerticalEdgePatch(ut, pos, 'top', val))}
                        style={{ ...tinySelect, width: '100%', textAlign: 'center' }}
                      />
                    </label>
                  </div>
                ) : isFloor ? (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4 }}>
                    <label style={miniFieldLabel}>
                      <span>X (mm)</span>
                      <NumericInput
                        allowNegative
                        min={-15000}
                        max={15000}
                        step={10}
                        value={Math.round(ut.planX ?? pos?.planX ?? 0)}
                        onChange={(val) => updateRoomUtility?.(ut.id, { planX: val })}
                        style={{ ...tinySelect, width: '100%', textAlign: 'center' }}
                      />
                    </label>
                    <label style={miniFieldLabel}>
                      <span>Y (mm)</span>
                      <NumericInput
                        allowNegative
                        min={-5000}
                        max={15000}
                        step={10}
                        value={Math.round(ut.planY ?? pos?.planY ?? 1250)}
                        onChange={(val) => updateRoomUtility?.(ut.id, { planY: val })}
                        style={{ ...tinySelect, width: '100%', textAlign: 'center' }}
                      />
                    </label>
                    <label style={miniFieldLabel}>
                      <span>ارتفاع (mm)</span>
                      <NumericInput
                        min={0}
                        max={ceilingMm}
                        step={10}
                        value={Math.round(ut.elevationMm ?? 0)}
                        onChange={(val) => updateRoomUtility?.(ut.id, { elevationMm: val })}
                        style={{ ...tinySelect, width: '100%', textAlign: 'center' }}
                      />
                    </label>
                  </div>
                ) : null}

                {/* ابعاد خود تجهیز: باکس (پکیج/پریز/هود) در برابر لوله (گاز/آب/فاضلاب) */}
                {isBox ? (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 4 }}>
                    <label style={miniFieldLabel}>
                      <span>عرض (mm)</span>
                      <NumericInput
                        min={10}
                        max={3000}
                        step={10}
                        value={boxWidthMm}
                        onChange={(val) => updateRoomUtility?.(ut.id, { widthMm: val, sizeMm: val })}
                        style={{ ...tinySelect, width: '100%', textAlign: 'center' }}
                      />
                    </label>
                    <label style={miniFieldLabel}>
                      <span>ارتفاع (mm)</span>
                      <NumericInput
                        min={10}
                        max={ceilingMm}
                        step={10}
                        value={boxHeightMm}
                        onChange={(val) => updateRoomUtility?.(ut.id, { heightMm: val })}
                        style={{ ...tinySelect, width: '100%', textAlign: 'center' }}
                      />
                    </label>
                    <label style={miniFieldLabel}>
                      <span>عمق از دیوار (mm)</span>
                      <NumericInput
                        min={1}
                        max={1000}
                        step={5}
                        value={depthFromWallMm}
                        onChange={(val) => updateRoomUtility?.(ut.id, { depthFromWallMm: val, depthMm: val })}
                        style={{ ...tinySelect, width: '100%', textAlign: 'center' }}
                      />
                    </label>
                    <label style={miniFieldLabel}>
                      <span>حریم ایمنی (mm)</span>
                      <NumericInput
                        min={0}
                        max={500}
                        step={5}
                        value={clearanceMm}
                        onChange={(val) => updateRoomUtility?.(ut.id, { clearanceMm: val })}
                        style={{ ...tinySelect, width: '100%', textAlign: 'center' }}
                      />
                    </label>
                  </div>
                ) : (
                  <>
                    {!isFloor && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <label style={miniFieldLabel}>
                          <span>حالت مسیر</span>
                          <select
                            aria-label="حالت مسیر لوله"
                            value={runMode}
                            onChange={(e) => updateRoomUtility?.(ut.id, { runMode: e.target.value })}
                            style={{ ...tinySelect, width: '100%' }}
                          >
                            {UTILITY_RUN_MODES.map((m) => (
                              <option key={m.id} value={m.id}>{m.label}</option>
                            ))}
                          </select>
                        </label>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                          <button
                            type="button"
                            onClick={() => updateRoomUtility?.(ut.id, { runMode: 'vertical_full' })}
                            style={{
                              ...spanQuickBtn,
                              borderColor: runMode === 'vertical_full' ? 'var(--t-accent)' : 'var(--t-border)',
                              color: runMode === 'vertical_full' ? 'var(--t-accent-light)' : 'var(--t-text-mute)',
                            }}
                          >
                            سرتاسری عمودی
                          </button>
                          <button
                            type="button"
                            onClick={() => updateRoomUtility?.(ut.id, { runMode: 'horizontal_full' })}
                            style={{
                              ...spanQuickBtn,
                              borderColor: runMode === 'horizontal_full' ? 'var(--t-accent)' : 'var(--t-border)',
                              color: runMode === 'horizontal_full' ? 'var(--t-accent-light)' : 'var(--t-text-mute)',
                            }}
                          >
                            سرتاسری افقی
                          </button>
                        </div>
                      </div>
                    )}

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4 }}>
                      <label style={miniFieldLabel}>
                        <span>قطر لوله ⌀ (mm)</span>
                        <NumericInput
                          min={1}
                          max={1000}
                          step={1}
                          value={diameterMm}
                          onChange={(val) => updateRoomUtility?.(ut.id, { diameterMm: val, sizeMm: val })}
                          style={{ ...tinySelect, width: '100%', textAlign: 'center' }}
                        />
                      </label>
                      <label style={miniFieldLabel}>
                        <span>فاصله از دیوار (mm)</span>
                        <NumericInput
                          min={1}
                          max={1000}
                          step={1}
                          value={depthFromWallMm}
                          onChange={(val) => updateRoomUtility?.(ut.id, { depthFromWallMm: val, depthMm: val })}
                          style={{ ...tinySelect, width: '100%', textAlign: 'center' }}
                        />
                      </label>
                      <label style={miniFieldLabel}>
                        <span>حریم ایمنی (mm)</span>
                        <NumericInput
                          min={0}
                          max={500}
                          step={1}
                          value={clearanceMm}
                          onChange={(val) => updateRoomUtility?.(ut.id, { clearanceMm: val })}
                          style={{ ...tinySelect, width: '100%', textAlign: 'center' }}
                        />
                      </label>
                    </div>

                    {/* نمایش زنده طول کل مسیر */}
                    <div style={metricReadoutRow}>
                      <span>طول کل مسیر (mm):</span>
                      <bdi style={{ color: 'var(--t-accent-light)', fontWeight: 700 }} className="tabular-nums">
                        {totalLenDisplay} mm
                        {pos?.segments?.length > 1 ? ` (${pos.segments.length} قطعه)` : ''}
                      </bdi>
                    </div>

                    {/* شیر قطع‌کن */}
                    {!isFloor && (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
                        <label style={{ ...checkLbl, fontSize: 10.5 }}>
                          <input
                            type="checkbox"
                            checked={Boolean(ut.hasValve)}
                            onChange={(e) => updateRoomUtility?.(ut.id, { hasValve: e.target.checked })}
                          />
                          <span>شیر قطع‌کن</span>
                        </label>
                        {ut.hasValve && (
                          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10, color: 'var(--t-text-mute)' }}>
                            <span>ارتفاع شیر (mm):</span>
                            <NumericInput
                              min={0}
                              max={ceilingMm}
                              step={10}
                              value={Math.round(ut.valveElevationMm ?? 1050)}
                              onChange={(val) => updateRoomUtility?.(ut.id, { valveElevationMm: val })}
                              style={{ ...tinySelect, width: 64, textAlign: 'center' }}
                            />
                          </label>
                        )}
                      </div>
                    )}
                  </>
                )}

                {/* رفتار برخورد با یونیت‌ها */}
                {!isFloor && (
                  <label style={miniFieldLabel}>
                    <span>رفتار برخورد با یونیت‌ها</span>
                    <select
                      aria-label="رفتار برخورد تأسیسات با یونیت‌ها"
                      value={policy}
                      onChange={(e) => updateRoomUtility?.(ut.id, { collisionPolicy: e.target.value })}
                      style={{ ...tinySelect, width: '100%' }}
                    >
                      {UTILITY_COLLISION_POLICIES.map((p) => (
                        <option key={p.id} value={p.id}>{p.label}</option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function RoomInspector({ section }) {
  const {
    wallUnits,
    roomConfig,
    parallaxStage = 'all',
    canvas2dView = 'plan',
    setCanvas2dView,
    activeUtilityDrawTool = null,
    setActiveUtilityDrawTool,
    setRoomConfig,
    changeRoomShape,
    addRoomOpening,
    updateRoomOpening,
    removeRoomOpening,
    addRoomColumn,
    updateRoomColumn,
    removeRoomColumn,
    addRoomUtility,
    updateRoomUtility,
    removeRoomUtility,
    clearUtilityDims,
    applyRoomUtilityPolicies,
    addSkewWallFromTriangle,
    setCadDraftMode,
  } = useDoorStore();

  const [roomFocusTab, setRoomFocusTab] = useState('auto'); // 'auto' | 'all' | 'utilities'
  const [pendingShapeChange, setPendingShapeChange] = useState(null);
  const [prevParallaxStage, setPrevParallaxStage] = useState(parallaxStage);
  if (parallaxStage !== prevParallaxStage) {
    setPrevParallaxStage(parallaxStage);
    if (parallaxStage === 'utilities') {
      setRoomFocusTab('auto');
    } else if (roomFocusTab === 'utilities') {
      setRoomFocusTab('auto');
    }
  }
  const [skewA, setSkewA] = useState(1000);
  const [skewB, setSkewB] = useState(1000);
  const [skewDiag, setSkewDiag] = useState(1450);
  const [skewStatus, setSkewStatus] = useState('');
  const [chainSegments, setChainSegments] = useState([
    { lengthMm: 2400, turnDeg: 0 },
    { lengthMm: 1600, turnDeg: 90 },
  ]);
  const [chainStartDeg, setChainStartDeg] = useState(0);

  const chainPreview = useMemo(
    () => buildMultiWallPreviewPoints(chainSegments, chainStartDeg),
    [chainSegments, chainStartDeg],
  );

  const skewResult = useMemo(
    () => solveCornerTriangle(skewA, skewB, skewDiag),
    [skewA, skewB, skewDiag],
  );

  const activeLayoutShape = useMemo(
    () => computeKitchenLayout(wallUnits, roomConfig).effectiveShape,
    [wallUnits, roomConfig],
  );

  const pendingAffectedUnits = useMemo(
    () =>
      pendingShapeChange
        ? getUnitsOnDisallowedWalls(wallUnits, pendingShapeChange.targetShape)
        : [],
    [pendingShapeChange, wallUnits],
  );

  const handleSelectRoomShape = (targetShape) => {
    const affected = getUnitsOnDisallowedWalls(wallUnits, targetShape);
    if (affected.length === 0) {
      setPendingShapeChange(null);
      if (typeof changeRoomShape === 'function') {
        changeRoomShape(targetShape, 'move_back');
      } else {
        setRoomConfig({ shape: targetShape });
      }
      return;
    }
    setPendingShapeChange({ targetShape });
  };

  const handleConfirmShapeChange = (strategy) => {
    if (!pendingShapeChange) return;
    const { targetShape } = pendingShapeChange;
    setPendingShapeChange(null);
    if (typeof changeRoomShape === 'function') {
      changeRoomShape(targetShape, strategy);
    } else {
      setRoomConfig({ shape: targetShape });
    }
  };

  const utilitiesOnly = roomFocusTab === 'utilities';
  const utilitiesFirst = utilitiesOnly || (roomFocusTab === 'auto' && parallaxStage === 'utilities');

  const handleDrawSkewWall = () => {
    if (!skewResult || typeof addSkewWallFromTriangle !== 'function') return;
    const backSpan = Math.max(600, Number(roomConfig.backWallMm) || 4200);
    const res = addSkewWallFromTriangle({
      aMm: skewA,
      bMm: skewB,
      diagMm: skewDiag,
      originX: -backSpan / 2,
      originY: WALL_BACK_INNER_Y_MM,
      thicknessMm: roomConfig.wallThicknessMm ?? WALL_THICKNESS_MM,
    });
    if (res?.entity) {
      setCadDraftMode?.(true);
      setSkewStatus(`دیوار قناس ثبت شد (${res.angleDeg.toFixed(1)}°)`);
    } else {
      setSkewStatus('ابعاد مثلث نامعتبر است');
    }
  };

  const utilitiesBlock = (
    <RoomUtilitiesSection
      roomConfig={roomConfig}
      wallUnits={wallUnits}
      highlighted={utilitiesFirst}
      canvas2dView={canvas2dView}
      setCanvas2dView={setCanvas2dView}
      activeUtilityDrawTool={activeUtilityDrawTool}
      setActiveUtilityDrawTool={setActiveUtilityDrawTool}
      addRoomUtility={addRoomUtility}
      updateRoomUtility={updateRoomUtility}
      removeRoomUtility={removeRoomUtility}
      clearUtilityDims={clearUtilityDims}
      applyRoomUtilityPolicies={applyRoomUtilityPolicies}
    />
  );

  return (
    <section className="studio-room-fields" dir="rtl">
      {section === 'surface' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {/* کارت ۱: صفحه رویه کابینت */}
          <div className="hig-card" style={subPanelBox}>
            <div className="hig-card-header">
              <label style={{ ...checkLbl, fontWeight: 800, color: 'var(--t-text)' }}>
                <input
                  type="checkbox"
                  checked={roomConfig.countertopEnabled !== false}
                  onChange={(e) => setRoomConfig({ countertopEnabled: e.target.checked })}
                />
                <span>صفحه روی کابینت (یک‌تکه)</span>
              </label>
              <span className="hig-badge hig-badge--accent tnum">
                ضخامت {Math.round(roomConfig.countertopThicknessMm || 32)}mm
              </span>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
              {COUNTERTOP_SWATCHES.map((sw) => (
                <button
                  key={sw.id}
                  type="button"
                  title={sw.label}
                  onClick={() => setRoomConfig({ countertopEnabled: true, countertopMaterialId: sw.id })}
                  style={{
                    ...swatchCircle,
                    background: sw.color,
                    outline: roomConfig.countertopMaterialId === sw.id ? '2px solid var(--t-accent)' : 'none',
                  }}
                />
              ))}
            </div>
            <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
              <span style={{ fontSize: 11, color: 'var(--t-text-mute)' }}>ضخامت:</span>
              {[28, 32, 38, 50].map((thk) => (
                <button
                  key={thk}
                  type="button"
                  aria-pressed={(roomConfig.countertopThicknessMm || 32) === thk}
                  onClick={() => setRoomConfig({ countertopThicknessMm: thk })}
                  style={{
                    ...stepTinyBtn,
                    background: (roomConfig.countertopThicknessMm || 32) === thk ? 'var(--t-accent)' : 'var(--t-bg-deep)',
                    color: (roomConfig.countertopThicknessMm || 32) === thk ? '#fff' : 'var(--t-text)',
                  }}
                >
                  {thk}mm
                </button>
              ))}
            </div>
          </div>

          {/* کارت ۲: دیوارپوش بین‌کابینتی */}
          <div className="hig-card" style={subPanelBox}>
            <div className="hig-card-header">
              <label style={{ ...checkLbl, fontWeight: 800, color: 'var(--t-text)' }}>
                <input
                  type="checkbox"
                  checked={roomConfig.backsplashEnabled !== false}
                  onChange={(e) => setRoomConfig({ backsplashEnabled: e.target.checked })}
                />
                <span>دیوارپوش بین‌کابینتی</span>
              </label>
              <span className="hig-badge">{roomConfig.backsplashEnabled !== false ? 'فعال' : 'غیرفعال'}</span>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {BACKSPLASH_SWATCHES.map((sw) => (
                <button
                  key={sw.id}
                  type="button"
                  title={sw.label}
                  onClick={() => setRoomConfig({ backsplashEnabled: true, backsplashMaterialId: sw.id })}
                  style={{
                    ...swatchCircle,
                    background: sw.color,
                    outline: roomConfig.backsplashMaterialId === sw.id ? '2px solid var(--t-accent)' : 'none',
                  }}
                />
              ))}
            </div>
          </div>

          {/* کارت ۳: پاخور پایین */}
          <div className="hig-card" style={subPanelBox}>
            <div className="hig-card-header">
              <label style={{ ...checkLbl, fontWeight: 800, color: 'var(--t-text)' }}>
                <input
                  type="checkbox"
                  checked={roomConfig.plinthEnabled !== false}
                  onChange={(e) => setRoomConfig({ plinthEnabled: e.target.checked })}
                />
                <span>پاخور پایین (سراسری)</span>
              </label>
              <span className="hig-badge hig-badge--accent tnum">
                {Math.round(roomConfig.plinthHeightMm ?? 100)}mm
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 11, color: 'var(--t-text-mute)' }}>ارتفاع پاخور (mm):</span>
              <NumericInput
                min={0}
                max={250}
                step={10}
                value={roomConfig.plinthHeightMm ?? 100}
                onChange={(val) => setRoomConfig({ plinthHeightMm: val, plinthEnabled: val > 0 })}
                style={{ ...tinySelect, width: 72, textAlign: 'center' }}
              />
            </div>
          </div>

          {/* کارت ۴: تاج بالای کابینت */}
          <div className="hig-card" style={subPanelBox}>
            <div className="hig-card-header">
              <label style={{ ...checkLbl, fontWeight: 800, color: 'var(--t-text)' }}>
                <input
                  type="checkbox"
                  checked={Boolean(roomConfig.crownEnabled)}
                  onChange={(e) => setRoomConfig({ crownEnabled: e.target.checked })}
                />
                <span>تاج بالای کابینت</span>
              </label>
              <span className="hig-badge">{roomConfig.crownEnabled ? 'فعال' : 'غیرفعال'}</span>
            </div>
            {roomConfig.crownEnabled && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 11, color: 'var(--t-text-mute)' }}>ارتفاع تاج (mm):</span>
                <NumericInput
                  min={40}
                  max={200}
                  step={5}
                  value={roomConfig.crownHeightMm ?? 80}
                  onChange={(val) => setRoomConfig({ crownHeightMm: val })}
                  style={{ ...tinySelect, width: 72, textAlign: 'center' }}
                />
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* تب سریع تمرکز روی تأسیسات یا کل اتاق */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
            <button
              type="button"
              onClick={() => setRoomFocusTab('all')}
              style={{
                ...miniChip,
                background: !utilitiesOnly ? 'var(--t-accent)' : 'var(--t-bg-panel)',
                color: !utilitiesOnly ? '#fff' : 'var(--t-text-mute)',
              }}
            >
              کل اتاق و دیوارها
            </button>
            <button
              type="button"
              onClick={() => setRoomFocusTab('utilities')}
              style={{
                ...miniChip,
                background: utilitiesOnly ? 'var(--t-accent)' : 'var(--t-bg-panel)',
                color: utilitiesOnly ? '#fff' : 'var(--t-text-mute)',
              }}
            >
              فقط تأسیسات ({(roomConfig.utilities || []).length})
            </button>
          </div>

          {utilitiesFirst && utilitiesBlock}

          {!utilitiesOnly && (
            <>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--t-text)' }}>
                اندازه دیوارها، سقف، بازشوها و ستون (میلی‌متر)
              </div>
              <div style={{ fontSize: 10.5, color: 'var(--t-text-faint)' }}>
                طول دیوار از کنج داخلی تا لبهٔ پایانی دیوار محاسبه می‌شود.
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4 }}>
                {[
                  { id: 'straight', label: 'دیوار صاف' },
                  { id: 'l_shape', label: 'فرم ال (L)' },
                  { id: 'u_shape', label: 'فرم یو (U)' },
                ].map((s) => {
                  const isActive = pendingShapeChange
                    ? pendingShapeChange.targetShape === s.id
                    : activeLayoutShape === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleSelectRoomShape(s.id)}
                      style={{
                        ...miniChip,
                        background: isActive ? 'var(--t-accent)' : 'var(--t-bg-panel)',
                        color: isActive ? '#fff' : 'var(--t-text)',
                      }}
                    >
                      {s.label}
                    </button>
                  );
                })}
              </div>

              {pendingShapeChange && pendingAffectedUnits.length > 0 && (
                <div
                  dir="rtl"
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: 'var(--t-bg-panel)',
                    border: '1px solid var(--t-border-strong)',
                  }}
                >
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--t-text)', lineHeight: 1.5 }}>
                    {pendingShapeChange.targetShape === 'l_shape'
                      ? `روی دیوار راست ${pendingAffectedUnits.length} یونیت وجود دارد. برای تبدیل به فرم ال (L) چه کاری انجام شود؟`
                      : `روی دیوارهای جانبی ${pendingAffectedUnits.length} یونیت وجود دارد. برای تبدیل به دیوار صاف چه کاری انجام شود؟`}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    <button
                      type="button"
                      onClick={() => handleConfirmShapeChange('move_back')}
                      style={{
                        ...miniChip,
                        background: 'var(--t-accent)',
                        color: '#fff',
                        borderColor: 'var(--t-accent)',
                      }}
                    >
                      انتقال به دیوار پشت
                    </button>
                    {pendingShapeChange.targetShape === 'l_shape' && (
                      <button
                        type="button"
                        onClick={() => handleConfirmShapeChange('move_left')}
                        style={{
                          ...miniChip,
                          background: 'var(--t-bg-deep)',
                          color: 'var(--t-text)',
                          borderColor: 'var(--t-border-strong)',
                        }}
                      >
                        انتقال به دیوار چپ
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleConfirmShapeChange('delete')}
                      style={{
                        ...miniChip,
                        background: 'transparent',
                        color: '#ef4444',
                        borderColor: '#ef4444',
                      }}
                    >
                      حذف این یونیت‌ها
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingShapeChange(null)}
                      style={{
                        ...miniChip,
                        background: 'transparent',
                        color: 'var(--t-text-mute)',
                        borderColor: 'var(--t-border)',
                      }}
                    >
                      انصراف
                    </button>
                  </div>
                </div>
              )}

              <WallSliderNumberRow
                label="طول دیوار اصلی (پشت):"
                value={roomConfig.backWallMm || 4200}
                min={600}
                max={25000}
                sliderMax={8000}
                step={10}
                presets={[
                  { val: 3000, label: '3000 mm' },
                  { val: 4000, label: '4000 mm' },
                  { val: 5000, label: '5000 mm' },
                ]}
                onChange={(val) => setRoomConfig({ backWallMm: val })}
              />

              {roomConfig.shape !== 'straight' && (
                <WallSliderNumberRow
                  label="طول دیوار چپ:"
                  value={roomConfig.leftWallMm || 2800}
                  min={600}
                  max={25000}
                  sliderMax={7000}
                  step={10}
                  presets={[
                    { val: 2400, label: '2400 mm' },
                    { val: 3000, label: '3000 mm' },
                    { val: 3930, label: '3930 mm' },
                  ]}
                  onChange={(val) => setRoomConfig({ leftWallMm: val })}
                />
              )}

              {roomConfig.shape === 'u_shape' && (
                <WallSliderNumberRow
                  label="طول دیوار راست:"
                  value={roomConfig.rightWallMm || 2800}
                  min={600}
                  max={25000}
                  sliderMax={7000}
                  step={10}
                  presets={[
                    { val: 2400, label: '2400 mm' },
                    { val: 3000, label: '3000 mm' },
                    { val: 3930, label: '3930 mm' },
                  ]}
                  onChange={(val) => setRoomConfig({ rightWallMm: val })}
                />
              )}

              <WallSliderNumberRow
                label="ارتفاع سقف:"
                value={roomConfig.ceilingHeightMm || 2800}
                min={1800}
                max={6000}
                sliderMax={3600}
                step={10}
                presets={[
                  { val: 2600, label: '2600 mm' },
                  { val: 2800, label: '2800 mm' },
                  { val: 3000, label: '3000 mm' },
                ]}
                onChange={(val) => setRoomConfig({ ceilingHeightMm: val })}
              />

              <WallSliderNumberRow
                label="ضخامت دیوار"
                value={roomConfig.wallThicknessMm ?? WALL_THICKNESS_MM}
                min={1}
                max={1000}
                sliderMax={300}
                onChange={(wallThicknessMm) => setRoomConfig({ wallThicknessMm })}
              />
              <WallSliderNumberRow
                label="ارتفاع نصب کابینت هوایی"
                value={roomConfig.wallMountHeightMm ?? DEFAULT_WALL_MOUNT_HEIGHT_MM}
                min={0}
                max={roomConfig.ceilingHeightMm || 2800}
                onChange={(wallMountHeightMm) => setRoomConfig({ wallMountHeightMm })}
              />

              {/* پنجره و درب اتاق */}
              <div style={sectionDivider}>
                <div style={sectionHeaderRow}>
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--t-text)' }}>پنجره و درب اتاق</span>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button type="button" onClick={() => addRoomOpening('window')} style={addSmallBtn}>
                      <Plus size={12} /> پنجره
                    </button>
                    <button type="button" onClick={() => addRoomOpening('door')} style={addSmallBtn}>
                      <Plus size={12} /> درب
                    </button>
                  </div>
                </div>

                {(roomConfig.openings || []).length === 0 ? (
                  <div style={{ fontSize: 10.5, color: 'var(--t-text-faint)' }}>
                    اگر آشپزخانه پنجره یا درب دارد با دکمه بالا اضافه کنید.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    {(roomConfig.openings || []).map((op, i) => (
                      <div key={op.id} style={{ ...openingRow, flexDirection: 'column', alignItems: 'stretch', gap: 4 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                          <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--t-text)' }}>
                            {op.kind === 'window' ? `پنجره ${i + 1}` : `درب ${i + 1}`}
                          </span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            <select
                              value={op.wallSide || 'back'}
                              onChange={(e) => updateRoomOpening(op.id, { wallSide: e.target.value })}
                              style={tinySelect}
                              title="دیوار محل قرارگیری"
                            >
                              <option value="back">دیوار پشت</option>
                              <option value="left">دیوار چپ</option>
                              <option value="right">دیوار راست</option>
                            </select>
                            <NumericInput
                              min={300}
                              max={6000}
                              step={10}
                              value={Math.round(op.widthMm || 1200)}
                              onChange={(val) => updateRoomOpening(op.id, { widthMm: val })}
                              style={{ ...tinySelect, width: 64, textAlign: 'center' }}
                              title="عرض دقیق بازشو (mm)"
                            />
                            <button
                              type="button"
                              onClick={() => removeRoomOpening(op.id)}
                              style={{ ...stepTinyBtn, color: 'var(--t-danger-light)' }}
                              title="حذف"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, fontSize: 10.5, color: 'var(--t-text-mute)' }}>
                          <span>فاصله از ابتدا (mm):</span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            <button
                              type="button"
                              onClick={() => updateRoomOpening(op.id, { offsetMm: Math.max(0, (op.offsetMm || 0) - 100) })}
                              style={stepTinyBtn}
                              title="جابه‌جایی ۱۰۰mm به چپ"
                            >
                              -۱۰۰
                            </button>
                            <NumericInput
                              min={0}
                              max={25000}
                              step={10}
                              value={Math.round(op.offsetMm || 0)}
                              onChange={(val) => updateRoomOpening(op.id, { offsetMm: val })}
                              style={{ ...tinySelect, width: 68, textAlign: 'center' }}
                            />
                            <button
                              type="button"
                              onClick={() => updateRoomOpening(op.id, { offsetMm: (op.offsetMm || 0) + 100 })}
                              style={stepTinyBtn}
                              title="جابه‌جایی ۱۰۰mm به راست"
                            >
                              +۱۰۰
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* ستون‌ها (دیواری + ستون آزاد وسط آشپزخانه) با منطق سفارشی */}
              <div style={sectionDivider}>
                <div style={sectionHeaderRow}>
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--t-text)' }}>ستون‌ها (دیواری و آزاد)</span>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button type="button" onClick={() => addRoomColumn?.('back')} style={addSmallBtn}>
                      <Plus size={12} /> دیواری
                    </button>
                    <button type="button" onClick={() => addRoomColumn?.({ wallSide: 'floor', planX: 0, planY: 1200 })} style={addSmallBtn}>
                      <Plus size={12} /> ستون آزاد
                    </button>
                  </div>
                </div>

                {(roomConfig.columns || []).length === 0 ? (
                  <div style={{ fontSize: 10.5, color: 'var(--t-text-faint)' }}>
                    ستون چسبیده به دیوار یا ستون آزاد وسط کف اضافه کنید.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {(roomConfig.columns || []).map((col, idx) => (
                      <div key={col.id} style={{ ...openingRow, flexDirection: 'column', alignItems: 'stretch', gap: 5 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                          <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--t-text)' }}>
                            {col.label || `ستون ${idx + 1}`}
                          </span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            <select
                              value={col.wallSide || 'back'}
                              onChange={(e) => updateRoomColumn?.(col.id, { wallSide: e.target.value })}
                              style={tinySelect}
                            >
                              <option value="back">دیوار اصلی</option>
                              <option value="left">دیوار چپ</option>
                              <option value="right">دیوار راست</option>
                              <option value="floor">ستون آزاد وسط کف</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => removeRoomColumn?.(col.id)}
                              style={{ ...stepTinyBtn, color: 'var(--t-danger-light)' }}
                              title="حذف ستون"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
                          {col.wallSide === 'floor' ? (
                            <>
                              <label style={miniFieldLabel}>
                                <span>X کف</span>
                                <NumericInput
                                  min={-5000}
                                  max={5000}
                                  step={20}
                                  value={Math.round(col.planX || 0)}
                                  onChange={(val) => updateRoomColumn?.(col.id, { planX: val })}
                                  style={{ ...tinySelect, width: '100%', textAlign: 'center' }}
                                />
                              </label>
                              <label style={miniFieldLabel}>
                                <span>Y کف</span>
                                <NumericInput
                                  min={-5000}
                                  max={5000}
                                  step={20}
                                  value={Math.round(col.planY || 1200)}
                                  onChange={(val) => updateRoomColumn?.(col.id, { planY: val })}
                                  style={{ ...tinySelect, width: '100%', textAlign: 'center' }}
                                />
                              </label>
                            </>
                          ) : (
                            <label style={miniFieldLabel}>
                              <span>فاصله (mm)</span>
                              <NumericInput
                                min={0}
                                max={25000}
                                step={10}
                                value={Math.round(col.offsetMm || 0)}
                                onChange={(val) => updateRoomColumn?.(col.id, { offsetMm: val })}
                                style={{ ...tinySelect, width: '100%', textAlign: 'center' }}
                              />
                            </label>
                          )}
                          <label style={miniFieldLabel}>
                            <span>عرض (mm)</span>
                            <NumericInput
                              min={50}
                              max={3000}
                              step={10}
                              value={Math.round(col.widthMm || 350)}
                              onChange={(val) => updateRoomColumn?.(col.id, { widthMm: val })}
                              style={{ ...tinySelect, width: '100%', textAlign: 'center' }}
                            />
                          </label>
                          <label style={miniFieldLabel}>
                            <span>عمق (mm)</span>
                            <NumericInput
                              min={50}
                              max={2500}
                              step={10}
                              value={Math.round(col.depthMm || 350)}
                              onChange={(val) => updateRoomColumn?.(col.id, { depthMm: val })}
                              style={{ ...tinySelect, width: '100%', textAlign: 'center' }}
                            />
                          </label>
                          {col.wallSide !== 'floor' && (
                            <label style={miniFieldLabel}>
                              <span>ارتفاع (mm)</span>
                              <NumericInput
                                min={200}
                                max={6000}
                                step={10}
                                value={Math.round(col.heightMm || roomConfig.ceilingHeightMm || 2800)}
                                onChange={(val) => updateRoomColumn?.(col.id, { heightMm: val })}
                                style={{ ...tinySelect, width: '100%', textAlign: 'center' }}
                              />
                            </label>
                          )}
                        </div>
                        {/* منطق سفارشی ستون: حالت پوشش + لقی دلخواه + تعداد طبقه */}
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto auto', gap: 4, alignItems: 'end' }}>
                          <label style={miniFieldLabel}>
                            <span>حالت ترکیب با کابینت</span>
                            <select
                              value={col.integrationMode || 'notch_wrap'}
                              onChange={(e) => updateRoomColumn?.(col.id, { integrationMode: e.target.value })}
                              style={{ ...tinySelect, width: '100%' }}
                            >
                              {COLUMN_INTEGRATION_MODES.map((m) => (
                                <option key={m.id} value={m.id}>{m.labelFa}</option>
                              ))}
                            </select>
                          </label>
                          <label style={miniFieldLabel}>
                            <span>لقی (mm)</span>
                            <NumericInput
                              min={0}
                              max={150}
                              step={5}
                              value={Math.round(col.clearanceMm ?? 10)}
                              onChange={(val) => updateRoomColumn?.(col.id, { clearanceMm: val })}
                              style={{ ...tinySelect, width: 52, textAlign: 'center' }}
                            />
                          </label>
                          {(col.integrationMode === 'shallow_cabinet') && (
                            <label style={miniFieldLabel}>
                              <span>قفسه</span>
                              <NumericInput
                                min={0}
                                max={8}
                                step={1}
                                value={Math.round(col.shallowShelvesCount ?? 2)}
                                onChange={(val) => updateRoomColumn?.(col.id, { shallowShelvesCount: val })}
                                style={{ ...tinySelect, width: 46, textAlign: 'center' }}
                              />
                            </label>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* سازنده تعاملی دیوارهای چندزاویه و شکسته (صاف ← ۹۰° ← ۹۰° ← ۴۵° / ۱۳۵° / دلخواه) */}
              <div className="hig-card" style={{ ...subPanelBox, marginTop: 8 }}>
                <div style={sectionHeaderRow}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 800, color: 'var(--t-text)' }}>
                    <RotateCw size={12} color="var(--t-accent-light)" />
                    <span>دیوارهای چندزاویه و شکسته (Multi-Angle)</span>
                  </span>
                </div>

                {/* پیش‌نمایش زنده SVG زنجیره دیوارها */}
                <div style={{ background: 'var(--t-bg-deep)', borderRadius: 10, border: '0.5px solid var(--t-border)', padding: 6, marginBottom: 6 }}>
                  <svg
                    viewBox={`${(chainPreview.bbox?.minX ?? 0) - 350} ${(chainPreview.bbox?.minY ?? 0) - 350} ${Math.max(800, ((chainPreview.bbox?.maxX ?? 1000) - (chainPreview.bbox?.minX ?? 0)) + 700)} ${Math.max(800, ((chainPreview.bbox?.maxY ?? 1000) - (chainPreview.bbox?.minY ?? 0)) + 700)}`}
                    style={{ width: '100%', height: 110, display: 'block' }}
                    aria-label="پیش‌نمایش مسیر دیوارهای چندزاویه"
                  >
                    <polyline
                      fill="none"
                      stroke="var(--t-accent-light)"
                      strokeWidth={Math.max(40, ((chainPreview.bbox?.maxX ?? 1000) - (chainPreview.bbox?.minX ?? 0)) * 0.025)}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={(chainPreview.points || []).map((p) => `${p.x},${p.y}`).join(' ')}
                    />
                    {(chainPreview.points || []).map((pt, pIdx) => (
                      <circle
                        key={pIdx}
                        cx={pt.x}
                        cy={pt.y}
                        r={Math.max(45, ((chainPreview.bbox?.maxX ?? 1000) - (chainPreview.bbox?.minX ?? 0)) * 0.03)}
                        fill={pIdx === 0 ? '#10b981' : '#f59e0b'}
                      />
                    ))}
                  </svg>
                </div>

                {/* پریست‌های سریع */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 8 }}>
                  {MULTI_WALL_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      style={{ ...addSmallBtn, justifyContent: 'flex-start', width: '100%' }}
                      onClick={() => {
                        setChainSegments(preset.segments.map((s) => ({ ...s })));
                        useDoorStore.getState().addMultiAngleWallChain?.(preset.segments, { startHeadingDeg: chainStartDeg });
                        setCadDraftMode?.(true);
                      }}
                    >
                      <Plus size={12} /> {preset.labelFa}
                    </button>
                  ))}
                </div>

                {/* سازنده پله‌به‌پله قطعات */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 5 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--t-text-mute)' }}>ساخت پله‌به‌پله زنجیره ({chainSegments.length} قطعه)</span>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <span style={{ fontSize: 10.5, color: 'var(--t-text-mute)' }}>زاویه شروع°</span>
                    <NumericInput
                      min={-180}
                      max={180}
                      allowNegative
                      value={chainStartDeg}
                      onChange={setChainStartDeg}
                      style={{ ...tinySelect, width: 52, textAlign: 'center' }}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginBottom: 6 }}>
                  {chainSegments.map((seg, sIdx) => (
                    <div key={sIdx} style={{ padding: 6, borderRadius: 8, background: 'var(--t-bg-deep)', border: '0.5px solid var(--t-border)', display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <span className="tnum" style={{ fontSize: 10.5, fontWeight: 800, color: 'var(--t-accent-light)' }}>#{sIdx + 1}</span>
                        <span style={{ fontSize: 10.5, color: 'var(--t-text-mute)' }}>طول (mm)</span>
                        <NumericInput
                          min={200}
                          max={12000}
                          step={50}
                          value={seg.lengthMm}
                          onChange={(val) =>
                            setChainSegments((prev) => prev.map((it, idx) => (idx === sIdx ? { ...it, lengthMm: val } : it)))
                          }
                          style={{ ...tinySelect, width: 68, textAlign: 'center' }}
                        />
                        <span style={{ fontSize: 10.5, color: 'var(--t-text-mute)' }}>چرخش°</span>
                        <NumericInput
                          min={-175}
                          max={175}
                          allowNegative
                          value={seg.turnDeg}
                          onChange={(val) =>
                            setChainSegments((prev) => prev.map((it, idx) => (idx === sIdx ? { ...it, turnDeg: val } : it)))
                          }
                          style={{ ...tinySelect, width: 54, textAlign: 'center' }}
                        />
                        {chainSegments.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setChainSegments((prev) => prev.filter((_, idx) => idx !== sIdx))}
                            style={{ ...stepTinyBtn, color: 'var(--t-danger-light)', marginRight: 'auto' }}
                            title="حذف این قطعه"
                          >
                            <Trash2 size={11} />
                          </button>
                        )}
                      </div>
                      <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                        {WALL_TURN_PRESETS.map((tp) => (
                          <button
                            key={tp.deg}
                            type="button"
                            aria-pressed={Number(seg.turnDeg) === tp.deg}
                            onClick={() =>
                              setChainSegments((prev) => prev.map((it, idx) => (idx === sIdx ? { ...it, turnDeg: tp.deg } : it)))
                            }
                            style={{
                              ...stepTinyBtn,
                              padding: '2px 5px',
                              fontSize: 10,
                              background: Number(seg.turnDeg) === tp.deg ? 'var(--t-accent)' : 'var(--t-bg-panel)',
                              color: Number(seg.turnDeg) === tp.deg ? '#fff' : 'var(--t-text-soft)',
                            }}
                          >
                            {tp.deg}°
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                  <button
                    type="button"
                    style={addSmallBtn}
                    onClick={() => setChainSegments((prev) => [...prev, { lengthMm: 1400, turnDeg: 90 }])}
                  >
                    <Plus size={12} /> + قطعه بعدی
                  </button>
                  <button
                    type="button"
                    className="studio-btn-primary"
                    style={{ justifyContent: 'center', fontSize: 11, padding: '5px 8px' }}
                    onClick={() => {
                      useDoorStore.getState().addMultiAngleWallChain?.(chainSegments, { startHeadingDeg: chainStartDeg });
                      setCadDraftMode?.(true);
                    }}
                  >
                    ساخت زنجیره روی پلان
                  </button>
                  <button
                    type="button"
                    style={spanQuickBtn}
                    onClick={() => {
                      const last = chainSegments[chainSegments.length - 1] || { lengthMm: 1400, turnDeg: 90 };
                      useDoorStore.getState().appendSegmentToMultiWallChain?.(last);
                      setCadDraftMode?.(true);
                    }}
                  >
                    + ادامه روی دیوار آخر
                  </button>
                  <button
                    type="button"
                    style={{ ...spanQuickBtn, color: 'var(--t-danger-light)' }}
                    onClick={() => useDoorStore.getState().clearMultiAngleWallChains?.()}
                  >
                    پاک‌کردن زنجیره‌ها
                  </button>
                </div>
              </div>

              {/* حجم‌های منفی فضایی (Boolean Cutout) */}
              <div style={sectionDivider}>
                <div style={sectionHeaderRow}>
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--t-text)' }}>
                    <Scissors size={12} style={{ marginLeft: 4 }} />
                    حجم منفی و برش خاص (هود / داکت)
                  </span>
                  <button
                    type="button"
                    onClick={() => useDoorStore.getState().addNegativeVolume?.({ label: 'دودکش هود / برش', shape: 'rect', widthMm: 220, depthMm: 220, heightMm: 720, elevationMm: 1450 })}
                    style={addSmallBtn}
                  >
                    <Plus size={12} /> حجم منفی
                  </button>
                </div>
                {(roomConfig.negativeVolumes || []).length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {(roomConfig.negativeVolumes || []).map((nv) => (
                      <div key={nv.id} style={{ ...openingRow, justifyContent: 'space-between' }}>
                        <span style={{ fontSize: 10.5, fontWeight: 700 }}>
                          {nv.label} ({nv.widthMm}×{nv.depthMm}×{nv.heightMm}mm)
                        </span>
                        <button
                          type="button"
                          onClick={() => useDoorStore.getState().removeNegativeVolume?.(nv.id)}
                          style={{ ...stepTinyBtn, color: 'var(--t-danger-light)' }}
                          title="حذف حجم منفی"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {!utilitiesFirst && utilitiesBlock}

              {/* قناسی (مثلث سه‌نقطه) */}
              <details className="studio-details">
                <summary>
                  <Compass size={13} color="var(--t-accent-light)" />
                  <span>قناسی (مثلث سه‌نقطه)</span>
                </summary>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingTop: 8 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4 }}>
                    <label style={miniFieldLabel}>
                      <span>ضلع ۱ (mm)</span>
                      <NumericInput
                        min={100}
                        max={25000}
                        step={10}
                        value={skewA}
                        onChange={(val) => { setSkewA(val); setSkewStatus(''); }}
                        style={{ ...tinySelect, width: '100%', textAlign: 'center' }}
                      />
                    </label>
                    <label style={miniFieldLabel}>
                      <span>ضلع ۲ (mm)</span>
                      <NumericInput
                        min={100}
                        max={25000}
                        step={10}
                        value={skewB}
                        onChange={(val) => { setSkewB(val); setSkewStatus(''); }}
                        style={{ ...tinySelect, width: '100%', textAlign: 'center' }}
                      />
                    </label>
                    <label style={miniFieldLabel}>
                      <span>قطر/وتر (mm)</span>
                      <NumericInput
                        min={100}
                        max={35000}
                        step={10}
                        value={skewDiag}
                        onChange={(val) => { setSkewDiag(val); setSkewStatus(''); }}
                        style={{ ...tinySelect, width: '100%', textAlign: 'center' }}
                      />
                    </label>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 6,
                      padding: '5px 8px',
                      borderRadius: 8,
                      background: 'var(--t-bg-panel)',
                      border: '1px solid var(--t-border)',
                      fontSize: 11,
                    }}
                  >
                    {skewResult ? (
                      <>
                        <span style={{ color: 'var(--t-text-soft)', fontWeight: 600 }}>
                          زاویه: <bdi style={{ color: 'var(--t-accent-light)' }}>{skewResult.angleDeg.toFixed(1)}°</bdi>
                        </span>
                        <span style={{ color: 'var(--t-text-mute)' }}>
                          انحراف: <bdi>{skewResult.skewDeg >= 0 ? '+' : ''}{skewResult.skewDeg.toFixed(1)}°</bdi>
                        </span>
                      </>
                    ) : (
                      <span style={{ color: 'var(--t-danger-light)' }}>ابعاد مثلث قناسی نامعتبر است</span>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={!skewResult}
                    onClick={handleDrawSkewWall}
                    style={{
                      ...addSmallBtn,
                      width: '100%',
                      justifyContent: 'center',
                      padding: '6px 10px',
                      opacity: skewResult ? 1 : 0.45,
                      cursor: skewResult ? 'pointer' : 'not-allowed',
                    }}
                  >
                    رسم دیوار قناس
                  </button>

                  {skewStatus && (
                    <div style={{ fontSize: 10.5, color: 'var(--t-success-light)', fontWeight: 600 }}>
                      {skewStatus}
                    </div>
                  )}
                </div>
              </details>
            </>
          )}
        </>
      )}
    </section>
  );
}

const parallaxPrefix = {
  fontSize: 10.5,
  fontWeight: 700,
  color: 'var(--t-text-faint)',
  padding: '0 6px 0 4px',
  whiteSpace: 'nowrap',
};

const sectionDivider = {
  borderTop: '1px solid var(--t-border)',
  paddingTop: 8,
  marginTop: 2,
};

const highlightedSectionBox = {
  border: '1px solid var(--t-accent)',
  borderRadius: 10,
  padding: 9,
  background: 'rgba(2, 132, 199, 0.06)',
};

const sectionHeaderRow = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: 6,
  marginBottom: 6,
};

const subPanelBox = {
  padding: 10,
  borderRadius: 14,
  background: 'var(--t-bg-panel)',
  border: '0.5px solid var(--t-border)',
  marginBottom: 8,
};

const subPanelTitle = {
  display: 'flex',
  alignItems: 'center',
  gap: 5,
  fontSize: 10.5,
  fontWeight: 700,
  color: 'var(--t-text-soft)',
  marginBottom: 5,
};

const drawToolBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  padding: '5px 8px',
  borderRadius: 7,
  border: '1px solid var(--t-border)',
  fontSize: 10.5,
  fontWeight: 600,
  cursor: 'pointer',
  textAlign: 'right',
};

const toolColorDot = {
  width: 8,
  height: 8,
  borderRadius: '50%',
  flexShrink: 0,
};

const cancelDrawBtn = {
  padding: '2px 7px',
  borderRadius: 6,
  border: '1px solid var(--t-danger)',
  background: 'rgba(239, 68, 68, 0.12)',
  color: 'var(--t-danger-light)',
  fontSize: 10,
  fontWeight: 700,
  cursor: 'pointer',
};

const clearDimsBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '2px 7px',
  borderRadius: 6,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-panel)',
  color: 'var(--t-text-mute)',
  fontSize: 10,
  fontWeight: 600,
  cursor: 'pointer',
};

const spanQuickBtn = {
  padding: '4px 6px',
  borderRadius: 7,
  border: '1px solid var(--t-border)',
  background: 'var(--t-bg-deep)',
  color: 'var(--t-text-mute)',
  fontSize: 10,
  fontWeight: 600,
  cursor: 'pointer',
};

const elevJumpBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 5,
  width: '100%',
  padding: '4px 8px',
  borderRadius: 7,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-deep)',
  color: 'var(--t-accent-light)',
  fontSize: 10.5,
  fontWeight: 600,
  cursor: 'pointer',
};

const metricReadoutRow = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 6,
  padding: '4px 7px',
  borderRadius: 7,
  background: 'var(--t-bg-deep)',
  border: '1px solid var(--t-border)',
  fontSize: 10.5,
  color: 'var(--t-text-mute)',
};

const collisionBannerBase = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  padding: '8px 9px',
  borderRadius: 9,
  marginBottom: 8,
  border: '1px solid var(--t-border)',
};

const collisionBannerOk = {
  ...collisionBannerBase,
  borderColor: 'rgba(22, 163, 74, 0.45)',
  background: 'rgba(22, 163, 74, 0.1)',
  color: 'var(--t-success-light)',
};

const collisionBannerWarn = {
  ...collisionBannerBase,
  borderColor: 'rgba(245, 158, 11, 0.5)',
  background: 'rgba(217, 119, 6, 0.12)',
  color: 'var(--t-warning-light)',
};

const collisionBannerDanger = {
  ...collisionBannerBase,
  borderColor: 'rgba(239, 68, 68, 0.55)',
  background: 'rgba(239, 68, 68, 0.12)',
  color: 'var(--t-danger-light)',
};

const applyPolicyBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 5,
  width: '100%',
  padding: '6px 9px',
  borderRadius: 8,
  border: 'none',
  background: 'var(--t-accent)',
  color: '#ffffff',
  fontSize: 11,
  fontWeight: 700,
  cursor: 'pointer',
};

const miniFieldLabel = {
  display: 'flex',
  flexDirection: 'column',
  gap: 2,
  fontSize: 9.5,
  fontWeight: 600,
  color: 'var(--t-text-mute)',
};

const miniChip = {
  padding: '5px 8px',
  borderRadius: 8,
  border: '1px solid var(--t-border)',
  fontSize: 11,
  fontWeight: 600,
  cursor: 'pointer',
};

const popRow = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 8,
  flexWrap: 'wrap',
};

const addSmallBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '4px 9px',
  borderRadius: 8,
  border: '1px solid var(--t-accent)',
  background: 'rgba(2, 132, 199, 0.12)',
  color: 'var(--t-accent-light)',
  fontSize: 11,
  fontWeight: 600,
  cursor: 'pointer',
};

const openingRow = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  padding: '6px 8px',
  borderRadius: 10,
  background: 'var(--t-bg-panel)',
  border: '1px solid var(--t-border)',
};

const stepTinyBtn = {
  background: 'var(--t-bg-app)',
  border: '1px solid var(--t-border-strong)',
  color: 'var(--t-text)',
  borderRadius: 6,
  padding: '2px 6px',
  fontSize: 11,
  cursor: 'pointer',
};

const tinySelect = {
  background: 'var(--t-bg-app)',
  border: '1px solid var(--t-border-strong)',
  color: 'var(--t-text)',
  borderRadius: 7,
  padding: '3px 5px',
  fontSize: 10.5,
};

const checkLbl = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  fontSize: 11.5,
  fontWeight: 600,
  color: 'var(--t-text)',
  cursor: 'pointer',
};

const swatchCircle = {
  width: 20,
  height: 20,
  borderRadius: '50%',
  border: '1px solid rgba(148,163,184,0.5)',
  cursor: 'pointer',
};

export default WallLayoutToolbar;
