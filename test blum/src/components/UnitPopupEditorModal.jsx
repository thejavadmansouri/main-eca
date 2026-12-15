import React, { useEffect, useMemo, useState } from 'react';
import {
  Box,
  Check,
  ClipboardList,
  ClipboardPaste,
  Copy,
  DoorOpen,
  Eye,
  Layers,
  Palette,
  Plus,
  RotateCw,
  Scissors,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import { NumericInput } from './NumericInput';
import { UnitLive3DPreview } from './UnitLive3DPreview';
import { PlusChoobDoorPicker } from './PlusChoobDoorPicker';
import { RalColorSection } from './RalColorSection';
import { useDoorStore } from '../store/useDoorStore';
import {
  buildUnitProductionPackage,
  STATION_LABELS_FA,
} from '../utils/unitProductionSsot';
import {
  CNC_FACE_TARGETS,
  CNC_SHAPE_TYPES,
  buildCncShapeGeometry,
} from '../utils/cncShapeBuilderEngine';
import {
  DOOR_SWING_MODES,
  PLINTH_PRESETS_MM,
  UNIT_PANEL_FACES,
  cycleEdgeThicknessMm,
  normalizeEdgeBanding4,
} from '../utils/cabinetToolsEngine';
import { CORNER_KEYS, CORNER_LABELS_FA, normalizeRectCorners } from '../utils/cornerCurveEngine';
import { DOOR_PATTERNS } from '../utils/doorPatterns';
import { BACK_TYPE_OPTIONS, HANDLE_STYLE_OPTIONS } from '../utils/designCatalogEngine';

const POPUP_TABS = [
  { id: 'dims', labelFa: '۱. ابعاد، زاویه و پشتی', Icon: Sliders },
  { id: 'door', labelFa: '۲. درب و ابزار CNC', Icon: DoorOpen },
  { id: 'faces', labelFa: '۳. تمام ۶ ضلع و نوار', Icon: Layers },
  { id: 'cnc_shapes', labelFa: '۴. شکل هندسی (مثبت/منفی)', Icon: Scissors },
  { id: 'production', labelFa: '۵. مراحل تولید و قطعات', Icon: ClipboardList },
];

const DOOR_STYLES = [
  { id: 'flat', labelFa: 'ساده / فلت' },
  { id: 'shaker', labelFa: 'شیکر / قاب‌دار' },
  { id: 'double_frame', labelFa: 'دوقاب کلاسیک' },
  { id: 'arch', labelFa: 'قوسی / آرک' },
  { id: 'glass', labelFa: 'شیشه‌خور' },
  { id: 'fluted', labelFa: 'کرکره‌ای / شیاردار' },
];

const BACK_CONSTRUCTION_OPTIONS = [
  { id: 'grooved', labelFa: 'شیاردار (Grooved)' },
  { id: 'rebated', labelFa: 'فیت / فالس (Rebated)' },
  { id: 'inset', labelFa: 'توکار بین دیواره (Inset)' },
  { id: 'overlay', labelFa: 'روکار / میخی پشت (Overlay)' },
];

const CAMERA_PRESET_BUTTONS = [
  { id: 'iso', labelFa: 'ایزومتریک' },
  { id: 'front', labelFa: 'جلو' },
  { id: 'back', labelFa: 'پشت' },
  { id: 'left', labelFa: 'چپ' },
  { id: 'right', labelFa: 'راست' },
  { id: 'top', labelFa: 'بالا' },
];

const ROTATION_PRESETS = [0, 45, 90, 135, 180, 270];
const BACK_THICKNESS_CHIPS = [4, 8, 16, 18];

function getFaceDimensionsMm(unit, face) {
  const w = Math.max(150, Number(unit?.width) || 600);
  const h = Math.max(200, Number(unit?.height) || 850);
  const d = Math.max(150, Number(unit?.depth) || 560);
  if (face === 'left_side' || face === 'right_side') return { w: d, h };
  if (face === 'top' || face === 'bottom' || face === 'countertop') return { w, h: d };
  return { w, h };
}

/**
 * پنجره پاپ‌آپ زندهٔ ویرایش کامل یونیت کنار پیش‌نمایش آنی ۳D/۲D + درب تخصصی + ۶ ضلع + CNC (مثبت/منفی) + مراحل تولید SSOT
 */
export function UnitPopupEditorModal({ unitId, onClose }) {
  const store = useDoorStore();
  const {
    wallUnits = [],
    catalogs,
    roomConfig,
    hardwareScope,
    copiedUnitRules,
    updateWallUnitDetails,
    updateWallUnitDoor,
    updateUnitPanelOverride,
    updateUnitEdgeBanding,
    updateUnitCorners,
    setUnitDoorSwing,
    addUnitCncShape,
    removeUnitCncShape,
    copyUnitRules,
    pasteUnitRules,
    registerWallUnitToOrder,
  } = store;

  const unit = wallUnits.find((u) => u.id === unitId) || null;
  const [activeTab, setActiveTab] = useState('dims');
  const [previewMode, setPreviewMode] = useState('3d'); // '3d' | '2d' | 'both'
  const [camPreset, setCamPreset] = useState('iso');
  const [doorOpenAngle, setDoorOpenAngle] = useState(0);
  const [previewFace, setPreviewFace] = useState('door');
  const [shapeType, setShapeType] = useState('circle');
  const [shapeOp, setShapeOp] = useState('negative');
  const [shapeRadius, setShapeRadius] = useState(80);
  const [shapeW, setShapeW] = useState(180);
  const [shapeH, setShapeH] = useState(120);
  const [shapeCornerR, setShapeCornerR] = useState(20);
  const [shapeAngle, setShapeAngle] = useState(0);
  const [shapeSweep, setShapeSweep] = useState(180);
  const [shapeSides, setShapeSides] = useState(6);
  const [shapeX, setShapeX] = useState(250);
  const [shapeY, setShapeY] = useState(300);
  const [shapeDepth, setShapeDepth] = useState(16);
  const [shapeThrough, setShapeThrough] = useState(true);
  const [shapeMaterialId, setShapeMaterialId] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  // بستن مودال با کلید Escape بدون بستن زودهنگام تمام‌صفحه استودیو
  useEffect(() => {
    if (!unitId) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [unitId, onClose]);

  const productionPkg = useMemo(() => {
    if (!unit) return { parts: [], totals: { pieceCount: 0, areaM2: 0, cncCount: 0, positiveCount: 0, negativeCount: 0 } };
    return buildUnitProductionPackage(unit, { catalogs, roomConfig, hardwareScope });
  }, [unit, catalogs, roomConfig, hardwareScope]);

  const faceDims = useMemo(() => getFaceDimensionsMm(unit, previewFace), [unit, previewFace]);

  const liveDraftShape = useMemo(
    () => ({
      id: '__draft_preview__',
      shape: shapeType,
      targetFace: previewFace,
      operation: shapeOp,
      xMm: shapeX,
      yMm: shapeY,
      radiusMm: shapeRadius,
      widthMm: shapeW,
      heightMm: shapeH,
      cornerRadiusMm: shapeCornerR,
      startAngleDeg: shapeAngle,
      sweepAngleDeg: shapeSweep,
      sides: shapeSides,
      rotationDeg: shapeAngle,
      depthMm: shapeDepth,
      throughCut: shapeOp === 'negative' && shapeThrough,
      materialId: shapeMaterialId || undefined,
    }),
    [
      shapeType,
      previewFace,
      shapeOp,
      shapeX,
      shapeY,
      shapeRadius,
      shapeW,
      shapeH,
      shapeCornerR,
      shapeAngle,
      shapeSweep,
      shapeSides,
      shapeDepth,
      shapeThrough,
      shapeMaterialId,
    ],
  );

  const liveDraftGeom = useMemo(() => buildCncShapeGeometry(liveDraftShape), [liveDraftShape]);

  if (!unitId || !unit) return null;

  const corners = normalizeRectCorners(unit.doorCorners);
  const existingShapes = Array.isArray(unit.cncShapes) ? unit.cncShapes : [];
  const materialsList = Array.isArray(catalogs?.materials) ? catalogs.materials : [];
  const patternList = Object.values(DOOR_PATTERNS || {});
  const curBackConn = unit.backConstruction === 'overlay_nailed' ? 'overlay' : (unit.backConstruction || 'grooved');
  const curBackThk = Number(unit.backThicknessMm) || (unit.backType === 'mdf_20' ? 20 : unit.backType === 'mdf_16' ? 16 : 4);

  const handleAddShape = () => {
    const label = `${CNC_SHAPE_TYPES.find((s) => s.id === shapeType)?.labelFa || shapeType} (${shapeOp === 'positive' ? 'مثبت' : 'منفی'})`;
    addUnitCncShape?.(unit.id, {
      ...liveDraftShape,
      id: undefined,
      label,
    });
    setStatusMsg('شکل هندسی CNC با موفقیت روی ضلع اعمال و با برش/۳D همگام شد.');
    setTimeout(() => setStatusMsg(''), 2400);
  };

  const handleRegisterOrder = () => {
    registerWallUnitToOrder?.(unit);
    setStatusMsg('یونیت با مشخصات زنده و مراحل تولید در سبد سفارش ثبت شد.');
    setTimeout(() => setStatusMsg(''), 2600);
  };

  const show3dPane = previewMode === '3d' || previewMode === 'both';
  const show2dPane = previewMode === '2d' || previewMode === 'both';

  const renderSvg2dPreview = (compactHeight = false) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: compactHeight ? '0 0 auto' : 1, minHeight: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--t-text-soft)' }}>
          نمای ۲D ضلع: {CNC_FACE_TARGETS.find((f) => f.id === previewFace)?.labelFa || previewFace}
          {' '}
          (<span className="tnum">{Math.round(faceDims.w)}×{Math.round(faceDims.h)} mm</span>)
        </span>
        <select
          value={previewFace}
          onChange={(e) => setPreviewFace(e.target.value)}
          style={miniSelect}
          aria-label="انتخاب ضلع پیش‌نمایش دوبعدی"
        >
          {CNC_FACE_TARGETS.map((f) => (
            <option key={f.id} value={f.id}>{f.labelFa}</option>
          ))}
        </select>
      </div>

      <div
        style={{
          flex: 1,
          minHeight: compactHeight ? 150 : 240,
          background: 'var(--t-bg-deep)',
          borderRadius: 12,
          border: '0.5px solid var(--t-border-strong)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 10,
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <svg
          viewBox={`-30 -30 ${faceDims.w + 60} ${faceDims.h + 60}`}
          style={{ width: '100%', height: '100%', maxHeight: compactHeight ? 160 : 340 }}
        >
          <rect
            x={0}
            y={0}
            width={faceDims.w}
            height={faceDims.h}
            rx={previewFace === 'door' ? Math.max(0, corners.tl?.radiusMm || corners.tr?.radiusMm || 0) : 0}
            fill={
              previewFace === 'door'
                ? (unit.doorColorHex || unit.color || '#cbd5e1')
                : (unit.panelOverrides?.[previewFace]?.colorHex || unit.carcassColorHex || '#e2e8f0')
            }
            fillOpacity={0.22}
            stroke="var(--t-accent-light)"
            strokeWidth={3}
          />
          {existingShapes
            .filter((s) => (s.targetFace || 'door') === previewFace)
            .map((s) => {
              const g = buildCncShapeGeometry(s);
              const pts = (g.points || []).map((pt) => `${pt.x},${pt.y}`).join(' ');
              const isPos = s.operation === 'positive';
              return (
                <polygon
                  key={s.id}
                  points={pts}
                  fill={isPos ? '#10b981' : '#ef4444'}
                  fillOpacity={0.35}
                  stroke={isPos ? '#10b981' : '#ef4444'}
                  strokeWidth={2.5}
                />
              );
            })}
          {activeTab === 'cnc_shapes' && liveDraftGeom.points?.length >= 3 && (
            <polygon
              points={liveDraftGeom.points.map((pt) => `${pt.x},${pt.y}`).join(' ')}
              fill={shapeOp === 'positive' ? '#10b981' : '#f59e0b'}
              fillOpacity={0.25}
              stroke={shapeOp === 'positive' ? '#34d399' : '#f59e0b'}
              strokeWidth={3}
              strokeDasharray="8,5"
            />
          )}
          <text
            x={faceDims.w / 2}
            y={-8}
            textAnchor="middle"
            fill="var(--t-text-soft)"
            fontSize={Math.max(18, faceDims.w * 0.04)}
          >
            {Math.round(faceDims.w)} mm
          </text>
        </svg>
      </div>
    </div>
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`ویرایش زنده یونیت ${unit.title || unit.unitType}`}
      style={overlayStyle}
      dir="rtl"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div style={modalStyle} className="hig-card">
        {/* هدر پاپ‌آپ با عنوان، کپی قوانین، ثبت و بستن */}
        <header style={headerStyle}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <div style={badgeIconBox}>
              <Box size={16} color="var(--t-accent-light)" />
            </div>
            <div style={{ minWidth: 0 }}>
              <strong style={{ fontSize: 15, color: 'var(--t-text)', display: 'block', lineHeight: 1.3 }}>
                ویرایش زنده: {unit.title || unit.unitType}
              </strong>
              <span className="tnum" style={{ fontSize: 12, color: 'var(--t-text-mute)' }}>
                {Math.round(unit.width || 600)}×{Math.round(unit.height || 850)}×{Math.round(unit.depth || 560)} mm
                {' '}· چرخش {Math.round(unit.rotationDeg || 0)}° · پشتی {BACK_CONSTRUCTION_OPTIONS.find((o) => o.id === curBackConn)?.labelFa || curBackConn}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => copyUnitRules?.(unit.id)}
              className="studio-btn-ghost"
              style={ghostBtn}
              title="کپی تمام قوانین و تنظیمات این یونیت"
            >
              <Copy size={13} /> <span>کپی قوانین</span>
            </button>
            {copiedUnitRules && (
              <button
                type="button"
                onClick={() => pasteUnitRules?.(unit.id)}
                className="studio-btn-ghost"
                style={ghostBtn}
                title="اعمال قوانین کپی‌شده به این یونیت"
              >
                <ClipboardPaste size={13} /> <span>چسباندن قوانین</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleRegisterOrder}
              className="studio-btn-primary"
              style={primaryBtn}
            >
              <Check size={13} /> <span>ثبت در سبد و تولید</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="بستن پاپ‌آپ"
              title="بستن (Escape)"
              style={closeBtnStyle}
            >
              <X size={16} />
            </button>
          </div>
        </header>

        {/* نوار ۵ تب تخصصی بالای پاپ‌آپ (از جمله تب مراحل تولید) */}
        <nav style={tabsBarStyle} aria-label="بخش‌های ویرایش یونیت">
          {POPUP_TABS.map(({ id, labelFa, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => setActiveTab(id)}
                style={{
                  ...tabBtnStyle,
                  background: active ? 'var(--t-accent)' : 'transparent',
                  color: active ? '#fff' : 'var(--t-text-soft)',
                  borderColor: active ? 'var(--t-accent)' : 'transparent',
                }}
              >
                <Icon size={13} />
                <span>{labelFa}</span>
              </button>
            );
          })}
        </nav>

        {statusMsg && (
          <div role="status" style={statusBanner}>
            {statusMsg}
          </div>
        )}

        {/* بدنه دوسطونی: پیش‌نمایش زنده ۳D/۲D کنار آپشن‌های ویرایشی */}
        <div style={bodySplitStyle}>
          {/* ستون چپ/راست پیش‌نمایش زنده یونیت */}
          <div style={previewPaneStyle}>
            <div style={previewHeaderRow}>
              <div className="studio-segment" style={segWrap}>
                {[
                  { id: '3d', labelFa: '۳D زنده', Icon: Box },
                  { id: '2d', labelFa: '۲D ضلع CNC', Icon: Scissors },
                  { id: 'both', labelFa: 'دوگانه', Icon: Eye },
                ].map(({ id, labelFa, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={previewMode === id}
                    onClick={() => setPreviewMode(id)}
                    style={{
                      ...segBtn,
                      background: previewMode === id ? 'var(--t-accent)' : 'transparent',
                      color: previewMode === id ? '#fff' : 'var(--t-text-soft)',
                    }}
                  >
                    <Icon size={12} /> <span>{labelFa}</span>
                  </button>
                ))}
              </div>

              {show3dPane && (
                <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                  {CAMERA_PRESET_BUTTONS.map((cam) => (
                    <button
                      key={cam.id}
                      type="button"
                      aria-pressed={camPreset === cam.id}
                      onClick={() => setCamPreset(cam.id)}
                      style={{
                        ...chipBtn,
                        background: camPreset === cam.id ? 'var(--t-accent-light)' : 'transparent',
                        color: camPreset === cam.id ? '#fff' : 'var(--t-text-mute)',
                      }}
                    >
                      {cam.labelFa}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* باکس بوم زنده ۳D همان یونیت */}
            {show3dPane && (
              <div
                style={{
                  flex: 1,
                  minHeight: previewMode === 'both' ? 240 : 340,
                  borderRadius: 12,
                  overflow: 'hidden',
                  border: '0.5px solid var(--t-border-strong)',
                  background: '#0f172a',
                  position: 'relative',
                }}
              >
                <UnitLive3DPreview
                  unit={unit}
                  doorOpenAngle={doorOpenAngle}
                  draftShape={activeTab === 'cnc_shapes' ? liveDraftShape : null}
                  cameraPreset={camPreset}
                />
              </div>
            )}

            {/* بوم ۲D ضلع CNC */}
            {show2dPane && renderSvg2dPreview(previewMode === 'both')}

            {/* اسلایدر زنده باز و بسته کردن درب در پیش‌نمایش ۳D */}
            <div style={sliderBarStyle} className="hig-card">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 700, color: 'var(--t-text)' }}>
                  <DoorOpen size={13} color="var(--t-accent-light)" />
                  تست باز و بسته شدن درب در ۳D
                </span>
                <span className="tnum" style={{ fontSize: 12, fontWeight: 800, color: 'var(--t-accent-light)' }}>
                  {Math.round(doorOpenAngle)}°
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input
                  type="range"
                  min={0}
                  max={110}
                  step={1}
                  value={doorOpenAngle}
                  onChange={(e) => setDoorOpenAngle(Number(e.target.value) || 0)}
                  aria-label="زاویه باز بودن درب در پیش‌نمایش زنده سه‌بعدی"
                  style={{ flex: 1, accentColor: 'var(--t-accent)' }}
                />
                {[0, 45, 95].map((ang) => (
                  <button
                    key={ang}
                    type="button"
                    onClick={() => setDoorOpenAngle(ang)}
                    style={{
                      ...chipBtn,
                      background: doorOpenAngle === ang ? 'var(--t-accent)' : 'transparent',
                      color: doorOpenAngle === ang ? '#fff' : 'var(--t-text-soft)',
                    }}
                  >
                    {ang === 0 ? 'بسته' : `${ang}°`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* ستون کنترل‌های تخصصی مطابق تب انتخاب‌شده */}
          <div style={controlsPaneStyle}>
            {/* تب ۱: ابعاد، زاویه چرخش و تنظیمات آزاد پنل پشتی */}
            {activeTab === 'dims' && (
              <div style={sectionCol}>
                <div className="hig-card" style={higCardBox}>
                  <div style={cardTitleRow}>ابعاد اصلی و موقعیت یونیت (mm)</div>
                  <div style={grid2}>
                    <label style={fieldLbl}>
                      <span>عرض (W)</span>
                      <NumericInput min={150} max={2800} value={unit.width || 600} onChange={(val) => updateWallUnitDetails?.(unit.id, { width: val })} style={numInput} />
                    </label>
                    <label style={fieldLbl}>
                      <span>ارتفاع (H)</span>
                      <NumericInput min={200} max={2800} value={unit.height || 850} onChange={(val) => updateWallUnitDetails?.(unit.id, { height: val })} style={numInput} />
                    </label>
                    <label style={fieldLbl}>
                      <span>عمق (D)</span>
                      <NumericInput min={150} max={1400} value={unit.depth || 560} onChange={(val) => updateWallUnitDetails?.(unit.id, { depth: val })} style={numInput} />
                    </label>
                    <label style={fieldLbl}>
                      <span>فاصله تا یونیت قبل</span>
                      <NumericInput min={0} max={6000} value={unit.gapBeforeMm || 0} onChange={(val) => updateWallUnitDetails?.(unit.id, { gapBeforeMm: val })} style={numInput} />
                    </label>
                    <label style={fieldLbl}>
                      <span>تعداد طبقه داخل</span>
                      <NumericInput min={0} max={8} value={unit.shelvesCount ?? 1} onChange={(val) => updateWallUnitDetails?.(unit.id, { shelvesCount: Math.round(val) })} style={numInput} />
                    </label>
                    <label style={fieldLbl}>
                      <span>تعداد درب / کشو</span>
                      <NumericInput min={1} max={6} value={unit.drawerCount ?? 3} onChange={(val) => updateWallUnitDetails?.(unit.id, { drawerCount: Math.round(val) })} style={numInput} />
                    </label>
                  </div>
                </div>

                <div className="hig-card" style={higCardBox}>
                  <div style={cardTitleRow}>
                    <RotateCw size={13} color="var(--t-accent-light)" />
                    <span>زاویه چرخش در پلان و ۳D (۰° تا ۳۶۰°)</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <div style={{ width: 92 }}>
                      <NumericInput
                        min={0}
                        max={360}
                        value={unit.rotationDeg || 0}
                        onChange={(val) => updateWallUnitDetails?.(unit.id, { rotationDeg: Math.round(val) % 360 })}
                        style={numInput}
                      />
                    </div>
                    {ROTATION_PRESETS.map((deg) => (
                      <button
                        key={deg}
                        type="button"
                        aria-pressed={Math.round(unit.rotationDeg || 0) === deg}
                        onClick={() => updateWallUnitDetails?.(unit.id, { rotationDeg: deg })}
                        style={{
                          ...chipBtn,
                          background: Math.round(unit.rotationDeg || 0) === deg ? 'var(--t-accent)' : 'var(--t-bg-deep)',
                          color: Math.round(unit.rotationDeg || 0) === deg ? '#fff' : 'var(--t-text)',
                        }}
                      >
                        {deg}°
                      </button>
                    ))}
                  </div>
                </div>

                {unit.category !== 'wall' && (
                  <div className="hig-card" style={higCardBox}>
                    <div style={cardTitleRow}>ارتفاع پاخور (mm)</div>
                    <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' }}>
                      {PLINTH_PRESETS_MM.map((pMm) => {
                        const active = (unit.plinthHeightMm ?? 100) === pMm;
                        return (
                          <button
                            key={pMm}
                            type="button"
                            aria-pressed={active}
                            onClick={() => updateWallUnitDetails?.(unit.id, { plinthHeightMm: pMm, plinthHeight: pMm })}
                            style={{
                              ...chipBtn,
                              background: active ? 'var(--t-accent)' : 'var(--t-bg-deep)',
                              color: active ? '#fff' : 'var(--t-text)',
                            }}
                          >
                            {pMm === 0 ? 'بدون پایه' : `${pMm}mm`}
                          </button>
                        );
                      })}
                      <div style={{ width: 84 }}>
                        <NumericInput
                          min={0}
                          max={300}
                          value={unit.plinthHeightMm ?? 100}
                          onChange={(val) => updateWallUnitDetails?.(unit.id, { plinthHeightMm: val, plinthHeight: val })}
                          style={numInput}
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div className="hig-card" style={higCardBox}>
                  <div style={cardTitleRow}>تنظیمات آزاد پنل پشتی یونیت</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 5, marginBottom: 8 }}>
                    {BACK_CONSTRUCTION_OPTIONS.map((opt) => {
                      const active = curBackConn === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => updateWallUnitDetails?.(unit.id, { backConstruction: opt.id })}
                          style={{
                            ...choiceBtn,
                            background: active ? 'var(--t-accent)' : 'var(--t-bg-deep)',
                            color: active ? '#fff' : 'var(--t-text)',
                            borderColor: active ? 'var(--t-accent)' : 'var(--t-border)',
                          }}
                        >
                          {opt.labelFa}
                        </button>
                      );
                    })}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap', marginBottom: 8 }}>
                    <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--t-text-mute)' }}>ضخامت پشتی:</span>
                    {BACK_THICKNESS_CHIPS.map((thk) => (
                      <button
                        key={thk}
                        type="button"
                        aria-pressed={curBackThk === thk}
                        onClick={() => updateWallUnitDetails?.(unit.id, {
                          backThicknessMm: thk,
                          backType: thk >= 18 ? 'mdf_20' : thk >= 16 ? 'mdf_16' : 'fiber_4',
                        })}
                        style={{
                          ...chipBtn,
                          background: curBackThk === thk ? 'var(--t-accent)' : 'var(--t-bg-deep)',
                          color: curBackThk === thk ? '#fff' : 'var(--t-text)',
                        }}
                      >
                        {thk}mm
                      </button>
                    ))}
                    <div style={{ width: 76 }}>
                      <NumericInput
                        min={3}
                        max={36}
                        value={curBackThk}
                        onChange={(val) => updateWallUnitDetails?.(unit.id, { backThicknessMm: val })}
                        style={numInput}
                      />
                    </div>
                  </div>

                  <div style={grid2}>
                    <label style={fieldLbl}>
                      <span>ساختار پشتی / نوع پنل</span>
                      <select
                        value={unit.backType || 'fiber_4'}
                        onChange={(e) => updateWallUnitDetails?.(unit.id, { backType: e.target.value })}
                        style={miniSelect}
                      >
                        {(BACK_TYPE_OPTIONS || []).map((b) => (
                          <option key={b.id} value={b.id}>{b.label}</option>
                        ))}
                      </select>
                    </label>
                    <label style={fieldLbl}>
                      <span>جنس و ورق پنل پشتی</span>
                      <select
                        value={unit.backMaterialId || ''}
                        onChange={(e) => updateWallUnitDetails?.(unit.id, { backMaterialId: e.target.value || null })}
                        style={miniSelect}
                      >
                        <option value="">هماهنگ با بدنه (پیش‌فرض)</option>
                        {materialsList.map((m) => (
                          <option key={m.id} value={m.id}>{m.label}</option>
                        ))}
                      </select>
                    </label>
                    <label style={fieldLbl}>
                      <span>عقب‌نشینی سرویس / هواخور پشت (mm)</span>
                      <NumericInput
                        min={0}
                        max={120}
                        value={unit.serviceVoidMm ?? 0}
                        onChange={(val) => updateWallUnitDetails?.(unit.id, { serviceVoidMm: val })}
                        style={numInput}
                      />
                    </label>
                  </div>
                </div>
              </div>
            )}

            {/* تب ۲: مانور تخصصی روی بخش درب (پلاس‌چوب، CNC، RAL، رگه، بازشو، کنج کِرو، دستگیره) */}
            {activeTab === 'door' && (
              <div style={sectionCol}>
                <div className="hig-card" style={higCardBox}>
                  <div style={cardTitleRow}>
                    <DoorOpen size={13} color="var(--t-accent-light)" />
                    <span>سبک بازشو و کنترل دستگیره</span>
                  </div>
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 8 }}>
                    {DOOR_SWING_MODES.map((m) => {
                      const active = (unit.doorSwing || 'left') === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setUnitDoorSwing?.(unit.id, m.id)}
                          style={{
                            ...chipBtn,
                            background: active ? 'var(--t-accent)' : 'var(--t-bg-deep)',
                            color: active ? '#fff' : 'var(--t-text)',
                          }}
                        >
                          {m.labelFa}
                        </button>
                      );
                    })}
                  </div>
                  <div style={grid2}>
                    <label style={fieldLbl}>
                      <span>مدل دستگیره</span>
                      <select
                        value={unit.handleStyle || 'bar'}
                        onChange={(e) => updateWallUnitDoor?.(unit.id, { handleStyle: e.target.value })}
                        style={miniSelect}
                      >
                        {(HANDLE_STYLE_OPTIONS || []).map((h) => (
                          <option key={h.id} value={h.id}>{h.label}</option>
                        ))}
                      </select>
                    </label>
                    <label style={fieldLbl}>
                      <span>جهت رگه ورق درب</span>
                      <div style={{ display: 'flex', gap: 4 }}>
                        {[
                          { id: 'vertical', labelFa: 'عمودی' },
                          { id: 'horizontal', labelFa: 'افقی' },
                        ].map((g) => {
                          const active = (unit.grainDirection || 'vertical') === g.id;
                          return (
                            <button
                              key={g.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => updateWallUnitDoor?.(unit.id, { grainDirection: g.id })}
                              style={{
                                ...chipBtn,
                                flex: 1,
                                background: active ? 'var(--t-accent)' : 'var(--t-bg-deep)',
                                color: active ? '#fff' : 'var(--t-text)',
                              }}
                            >
                              {g.labelFa}
                            </button>
                          );
                        })}
                      </div>
                    </label>
                  </div>
                </div>

                {/* انتخاب مدل پلاس‌چوب (۳۴ مدل آماده) */}
                <div className="hig-card" style={higCardBox}>
                  <PlusChoobDoorPicker
                    compact
                    stepLabel="مدل‌های استاندارد پلاس‌چوب"
                    doorModelCode={unit.doorModelCode || ''}
                    onSelectDoor={(door) =>
                      updateWallUnitDoor?.(unit.id, {
                        doorModelCode: door.code,
                        doorStyle: door.studioStyleId || 'shaker',
                        finish: door.defaultFinish || 'membrane',
                        ...(door.defaultColorHex ? { doorColorHex: door.defaultColorHex, color: door.defaultColorHex } : {}),
                      })
                    }
                    onClearDoor={() => updateWallUnitDoor?.(unit.id, { doorModelCode: '' })}
                  />
                </div>

                {/* سبک CNC درب، الگوی ابزار و عرض کلاف */}
                <div className="hig-card" style={higCardBox}>
                  <div style={cardTitleRow}>طرح CNC و هندسه کلاف درب</div>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 8 }}>
                    {DOOR_STYLES.map((st) => {
                      const active = (unit.doorStyle || 'flat') === st.id;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => updateWallUnitDoor?.(unit.id, { doorStyle: st.id })}
                          style={{
                            ...chipBtn,
                            background: active ? 'var(--t-accent)' : 'var(--t-bg-deep)',
                            color: active ? '#fff' : 'var(--t-text)',
                          }}
                        >
                          {st.labelFa}
                        </button>
                      );
                    })}
                  </div>
                  <div style={grid2}>
                    <label style={fieldLbl}>
                      <span>الگوی دقیق ابزار CNC</span>
                      <select
                        value={unit.doorStyle || 'flat'}
                        onChange={(e) => updateWallUnitDoor?.(unit.id, { doorStyle: e.target.value })}
                        style={miniSelect}
                      >
                        {patternList.map((pat) => (
                          <option key={pat.id} value={pat.id}>{pat.label}</option>
                        ))}
                      </select>
                    </label>
                    <label style={fieldLbl}>
                      <span>جنس ورق درب</span>
                      <select
                        value={unit.doorMaterialId || ''}
                        onChange={(e) => updateWallUnitDoor?.(unit.id, { doorMaterialId: e.target.value })}
                        style={miniSelect}
                      >
                        <option value="">انتخاب ورق درب...</option>
                        {materialsList.map((m) => (
                          <option key={m.id} value={m.id}>{m.label}</option>
                        ))}
                      </select>
                    </label>
                    <label style={fieldLbl}>
                      <span>عرض کلاف قاب (mm)</span>
                      <NumericInput
                        min={30}
                        max={160}
                        value={unit.frameWidth ?? 65}
                        onChange={(val) => updateWallUnitDoor?.(unit.id, { frameWidth: val })}
                        style={numInput}
                      />
                    </label>
                  </div>
                </div>

                {/* انتخاب رنگ RAL و سفارشی */}
                <div className="hig-card" style={higCardBox}>
                  <RalColorSection
                    stepLabel="کد رنگ درب (RAL · NCS · Nova)"
                    ralCode={unit.ralCode || ''}
                    ralNameFa={unit.ralNameFa || ''}
                    color={unit.doorColorHex || unit.color || '#e2e8f0'}
                    colorAssignMode={unit.colorAssignMode || 'UNASSIGNED'}
                    onSelectRal={(entry) =>
                      updateWallUnitDoor?.(unit.id, {
                        ralCode: entry.ralCode,
                        ralNameFa: entry.nameFa,
                        doorColorHex: entry.hex,
                        color: entry.hex,
                        colorAssignMode:
                          entry.system === 'RAL' ? 'RAL_ASSIGNED' : (entry.system || 'RAL_ASSIGNED'),
                      })
                    }
                    onCustomColor={(code, hex) =>
                      updateWallUnitDoor?.(unit.id, {
                        ralCode: code || '',
                        ralNameFa: 'رنگ سفارشی',
                        doorColorHex: hex,
                        color: hex,
                        colorAssignMode: 'CUSTOM_COLOR',
                      })
                    }
                    onClearColor={() =>
                      updateWallUnitDoor?.(unit.id, {
                        ralCode: '',
                        ralNameFa: '',
                        doorColorHex: '',
                        colorAssignMode: 'UNASSIGNED',
                      })
                    }
                  />
                </div>

                {/* کِرو / پخ مستقل ۴ کنج درب با curveStartMm و R */}
                <div className="hig-card" style={higCardBox}>
                  <div style={cardTitleRow}>کِرو و پخ مستقل ۴ گوشه درب (R + شروع قوس)</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {CORNER_KEYS.map((cKey) => {
                      const cur = corners[cKey] || { type: 'square', radiusMm: 0, curveStartMm: 0 };
                      const curType = cur.type || cur.mode || 'square';
                      return (
                        <div key={cKey} style={cornerCardRow}>
                          <span style={{ fontSize: 11.5, fontWeight: 700, minWidth: 74, color: 'var(--t-text)' }}>
                            {CORNER_LABELS_FA[cKey]}
                          </span>
                          <div style={{ display: 'flex', gap: 3 }}>
                            {[
                              { id: 'square', labelFa: 'گونیا' },
                              { id: 'fillet', labelFa: 'کِرو R' },
                              { id: 'chamfer', labelFa: 'پخ' },
                            ].map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                aria-pressed={curType === m.id}
                                onClick={() =>
                                  updateUnitCorners?.(unit.id, 'doorCorners', {
                                    [cKey]: {
                                      type: m.id,
                                      radiusMm: m.id === 'square' ? 0 : cur.radiusMm || 35,
                                      curveStartMm: m.id === 'square' ? 0 : cur.curveStartMm || 35,
                                    },
                                  })
                                }
                                style={{
                                  ...chipBtn,
                                  background: curType === m.id ? 'var(--t-accent)' : 'var(--t-bg-panel)',
                                  color: curType === m.id ? '#fff' : 'var(--t-text)',
                                }}
                              >
                                {m.labelFa}
                              </button>
                            ))}
                          </div>
                          {curType !== 'square' && (
                            <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginRight: 'auto' }}>
                              <span style={{ fontSize: 10.5, color: 'var(--t-text-mute)' }}>R</span>
                              <div style={{ width: 58 }}>
                                <NumericInput
                                  min={4}
                                  max={300}
                                  value={cur.radiusMm || 35}
                                  onChange={(val) =>
                                    updateUnitCorners?.(unit.id, 'doorCorners', {
                                      [cKey]: { ...cur, radiusMm: val },
                                    })
                                  }
                                  style={numInput}
                                />
                              </div>
                              <span style={{ fontSize: 10.5, color: 'var(--t-text-mute)' }}>شروع</span>
                              <div style={{ width: 58 }}>
                                <NumericInput
                                  min={0}
                                  max={300}
                                  value={cur.curveStartMm || cur.radiusMm || 35}
                                  onChange={(val) =>
                                    updateUnitCorners?.(unit.id, 'doorCorners', {
                                      [cKey]: { ...cur, curveStartMm: val },
                                    })
                                  }
                                  style={numInput}
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* تب ۳: ویرایش مستقل تک‌تک ۶ ضلع (ابعاد، ضخامت، جنس، پخ، نوارلبه ۴ لبه) */}
            {activeTab === 'faces' && (
              <div style={sectionCol}>
                {UNIT_PANEL_FACES.map((face) => {
                  const ov = unit.panelOverrides?.[face.id] || {};
                  const eb = normalizeEdgeBanding4(ov.edges);
                  const defDims = getFaceDimensionsMm(unit, face.id);
                  return (
                    <div key={face.id} className="hig-card" style={higCardBox}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <strong style={{ fontSize: 12.5, color: 'var(--t-text)' }}>{face.labelFa}</strong>
                        <span className="tnum" style={{ fontSize: 11, color: 'var(--t-text-mute)' }}>
                          ابعاد پیش‌فرض: {Math.round(defDims.w)}×{Math.round(defDims.h)} mm
                        </span>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6, marginBottom: 8 }}>
                        <label style={fieldLbl}>
                          <span>عرض (mm)</span>
                          <NumericInput
                            min={50}
                            max={3600}
                            value={ov.widthMm ?? Math.round(defDims.w)}
                            onChange={(val) => updateUnitPanelOverride?.(unit.id, face.id, { widthMm: val })}
                            style={numInput}
                          />
                        </label>
                        <label style={fieldLbl}>
                          <span>طول (mm)</span>
                          <NumericInput
                            min={50}
                            max={3600}
                            value={ov.heightMm ?? Math.round(defDims.h)}
                            onChange={(val) => updateUnitPanelOverride?.(unit.id, face.id, { heightMm: val })}
                            style={numInput}
                          />
                        </label>
                        <label style={fieldLbl}>
                          <span>ضخامت (mm)</span>
                          <NumericInput
                            min={3}
                            max={50}
                            value={ov.thicknessMm ?? (face.id === 'back' ? curBackThk : 16)}
                            onChange={(val) => updateUnitPanelOverride?.(unit.id, face.id, { thicknessMm: val })}
                            style={numInput}
                          />
                        </label>
                        <label style={fieldLbl}>
                          <span>پخ / اریب (°)</span>
                          <NumericInput
                            min={0}
                            max={60}
                            value={ov.bevelDeg ?? 0}
                            onChange={(val) => updateUnitPanelOverride?.(unit.id, face.id, { bevelDeg: val, miter45: val >= 30 })}
                            style={numInput}
                          />
                        </label>
                      </div>

                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 8 }}>
                        <select
                          value={ov.materialId || ''}
                          onChange={(e) => updateUnitPanelOverride?.(unit.id, face.id, { materialId: e.target.value || null })}
                          style={{ ...miniSelect, flex: 1 }}
                          aria-label={`جنس ورق ${face.labelFa}`}
                        >
                          <option value="">جنس پیش‌فرض یونیت</option>
                          {materialsList.map((m) => (
                            <option key={m.id} value={m.id}>{m.label}</option>
                          ))}
                        </select>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'var(--t-text-mute)' }}>
                          <Palette size={12} />
                          <input
                            type="color"
                            value={ov.colorHex || (face.id === 'door' ? (unit.doorColorHex || '#c88d55') : (unit.carcassColorHex || '#e2e8f0'))}
                            onChange={(e) => updateUnitPanelOverride?.(unit.id, face.id, { colorHex: e.target.value })}
                            aria-label={`رنگ اختصاصی ${face.labelFa}`}
                            style={colorPickerStyle}
                          />
                        </label>
                      </div>

                      {/* نوارلبه دیداری ۴ لبه (کلیک برای 0 -> 1 -> 2mm) */}
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 4 }}>
                        {[
                          { key: 'top', label: 'بالا' },
                          { key: 'right', label: 'راست' },
                          { key: 'bottom', label: 'پایین' },
                          { key: 'left', label: 'چپ' },
                        ].map((edge) => {
                          const thk = eb[edge.key] || 0;
                          return (
                            <button
                              key={edge.key}
                              type="button"
                              onClick={() =>
                                updateUnitEdgeBanding?.(unit.id, face.id, {
                                  ...eb,
                                  [edge.key]: cycleEdgeThicknessMm(thk),
                                })
                              }
                              style={{
                                ...edgeBtn,
                                borderColor: thk >= 2 ? '#10b981' : thk === 1 ? 'var(--t-accent)' : 'var(--t-border)',
                                color: thk >= 2 ? '#10b981' : thk === 1 ? 'var(--t-accent-light)' : 'var(--t-text-mute)',
                              }}
                            >
                              {edge.label}: {thk ? `${thk}mm` : 'ندارد'}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* تب ۴: سازنده شکل هندسی CNC با حجم مثبت و منفی */}
            {activeTab === 'cnc_shapes' && (
              <div style={sectionCol}>
                <div className="hig-card" style={higCardBox}>
                  <div style={cardTitleRow}>نوع عملیات و ضلع هدف</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 8 }}>
                    {[
                      { id: 'negative', labelFa: 'حجم منفی (برش / جیب CNC)' },
                      { id: 'positive', labelFa: 'حجم مثبت (برجستگی / قطعه اضافه)' },
                    ].map((op) => {
                      const active = shapeOp === op.id;
                      const col = op.id === 'positive' ? '#059669' : '#dc2626';
                      return (
                        <button
                          key={op.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setShapeOp(op.id)}
                          style={{
                            ...choiceBtn,
                            background: active ? col : 'var(--t-bg-deep)',
                            color: active ? '#fff' : 'var(--t-text)',
                            borderColor: active ? col : 'var(--t-border)',
                          }}
                        >
                          {op.labelFa}
                        </button>
                      );
                    })}
                  </div>

                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 8 }}>
                    {CNC_FACE_TARGETS.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        aria-pressed={previewFace === f.id}
                        onClick={() => setPreviewFace(f.id)}
                        style={{
                          ...chipBtn,
                          background: previewFace === f.id ? 'var(--t-accent)' : 'var(--t-bg-deep)',
                          color: previewFace === f.id ? '#fff' : 'var(--t-text)',
                        }}
                      >
                        {f.labelFa}
                      </button>
                    ))}
                  </div>

                  <div style={cardTitleRow}>شکل هندسی دقیق</div>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 8 }}>
                    {CNC_SHAPE_TYPES.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        aria-pressed={shapeType === st.id}
                        onClick={() => setShapeType(st.id)}
                        style={{
                          ...chipBtn,
                          background: shapeType === st.id ? 'var(--t-accent)' : 'var(--t-bg-deep)',
                          color: shapeType === st.id ? '#fff' : 'var(--t-text)',
                        }}
                      >
                        {st.labelFa}
                      </button>
                    ))}
                  </div>

                  <div style={grid3}>
                    <label style={fieldLbl}>
                      <span>مرکز X (mm)</span>
                      <NumericInput min={0} max={4000} value={shapeX} onChange={setShapeX} style={numInput} />
                    </label>
                    <label style={fieldLbl}>
                      <span>مرکز Y (mm)</span>
                      <NumericInput min={0} max={4000} value={shapeY} onChange={setShapeY} style={numInput} />
                    </label>
                    <label style={fieldLbl}>
                      <span>{shapeOp === 'positive' ? 'ضخامت برجستگی (mm)' : 'عمق CNC (mm)'}</span>
                      <NumericInput min={1} max={80} value={shapeDepth} onChange={setShapeDepth} style={numInput} />
                    </label>

                    {(shapeType === 'circle' || shapeType === 'arc_sector' || shapeType === 'regular_polygon') && (
                      <label style={fieldLbl}>
                        <span>شعاع R (mm)</span>
                        <NumericInput min={5} max={1500} value={shapeRadius} onChange={setShapeRadius} style={numInput} />
                      </label>
                    )}

                    {(shapeType === 'rounded_rect' || shapeType === 'slot_capsule') && (
                      <>
                        <label style={fieldLbl}>
                          <span>عرض W (mm)</span>
                          <NumericInput min={10} max={3000} value={shapeW} onChange={setShapeW} style={numInput} />
                        </label>
                        <label style={fieldLbl}>
                          <span>ارتفاع H (mm)</span>
                          <NumericInput min={10} max={3000} value={shapeH} onChange={setShapeH} style={numInput} />
                        </label>
                      </>
                    )}

                    {shapeType === 'rounded_rect' && (
                      <label style={fieldLbl}>
                        <span>شعاع کنج R (mm)</span>
                        <NumericInput min={0} max={500} value={shapeCornerR} onChange={setShapeCornerR} style={numInput} />
                      </label>
                    )}

                    {shapeType === 'arc_sector' && (
                      <>
                        <label style={fieldLbl}>
                          <span>زاویه شروع (°)</span>
                          <NumericInput min={-360} max={360} allowNegative value={shapeAngle} onChange={setShapeAngle} style={numInput} />
                        </label>
                        <label style={fieldLbl}>
                          <span>گستره کمان (°)</span>
                          <NumericInput min={10} max={360} value={shapeSweep} onChange={setShapeSweep} style={numInput} />
                        </label>
                      </>
                    )}

                    {shapeType === 'regular_polygon' && (
                      <label style={fieldLbl}>
                        <span>تعداد ضلع N</span>
                        <NumericInput min={3} max={24} value={shapeSides} onChange={(v) => setShapeSides(Math.round(v))} style={numInput} />
                      </label>
                    )}

                    {shapeType !== 'circle' && (
                      <label style={fieldLbl}>
                        <span>چرخش شکل (°)</span>
                        <NumericInput min={-360} max={360} allowNegative value={shapeAngle} onChange={setShapeAngle} style={numInput} />
                      </label>
                    )}
                  </div>

                  {shapeOp === 'negative' ? (
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, marginTop: 8, cursor: 'pointer', color: 'var(--t-text)' }}>
                      <input type="checkbox" checked={shapeThrough} onChange={(e) => setShapeThrough(e.target.checked)} />
                      <span>برش عبوری کامل (Through-Cut) — در صورت تیک‌نخوردن جیب CNC به عمق {shapeDepth}mm می‌شود</span>
                    </label>
                  ) : (
                    <label style={{ ...fieldLbl, marginTop: 8 }}>
                      <span>جنس ورق قطعه حجم مثبت</span>
                      <select
                        value={shapeMaterialId}
                        onChange={(e) => setShapeMaterialId(e.target.value)}
                        style={miniSelect}
                      >
                        <option value="">هماهنگ با درب / بدنه</option>
                        {materialsList.map((m) => (
                          <option key={m.id} value={m.id}>{m.label}</option>
                        ))}
                      </select>
                    </label>
                  )}

                  <button type="button" onClick={handleAddShape} className="studio-btn-primary" style={{ ...primaryBtn, width: '100%', justifyContent: 'center', marginTop: 10 }}>
                    <Plus size={14} /> <span>اعمال شکل هندسی روی {CNC_FACE_TARGETS.find((f) => f.id === previewFace)?.labelFa}</span>
                  </button>
                </div>

                {existingShapes.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <strong style={{ fontSize: 12, color: 'var(--t-text)' }}>اشکال ثبت‌شده روی این یونیت ({existingShapes.length})</strong>
                    {existingShapes.map((sh) => {
                      const isPos = sh.operation === 'positive';
                      return (
                        <div key={sh.id} style={shapeRowStyle} className="hig-card">
                          <span style={{ fontSize: 11.5, fontWeight: 700, color: isPos ? '#10b981' : '#f87171' }}>
                            {isPos ? 'مثبت +' : 'منفی -'} · {CNC_FACE_TARGETS.find((f) => f.id === sh.targetFace)?.labelFa} · {sh.label || sh.shape}
                            <span className="tnum" style={{ color: 'var(--t-text-mute)', marginRight: 6 }}>
                              ({Math.round(sh.xMm)},{Math.round(sh.yMm)})
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() => removeUnitCncShape?.(unit.id, sh.id)}
                            style={delTinyBtn}
                            title="حذف شکل"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* تب ۵: تفکیک قطعات و مراحل تولید ایستگاهی (SSOT 100% همگام با سبد) */}
            {activeTab === 'production' && (
              <div style={sectionCol}>
                <div style={kpiRowStyle} className="hig-card">
                  <span>کل قطعات: <strong className="tnum">{productionPkg.totals.pieceCount} عدد</strong></span>
                  <span>مساحت ورق: <strong className="tnum">{productionPkg.totals.areaM2} m²</strong></span>
                  <span>قطعات CNC: <strong className="tnum">{productionPkg.totals.cncCount}</strong></span>
                  <span>حجم مثبت/منفی: <strong className="tnum">{productionPkg.totals.positiveCount}/{productionPkg.totals.negativeCount}</strong></span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {productionPkg.parts.map((part) => (
                    <div key={part.id || part._idx} style={prodRowStyle} className="hig-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                          <span className="hig-badge hig-badge--accent" style={catBadgeStyle}>
                            {part._categoryFa}
                          </span>
                          <strong style={{ fontSize: 12, color: 'var(--t-text)', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {part.name || part.partType}
                          </strong>
                        </div>
                        <span className="tnum" style={{ fontSize: 12, fontWeight: 800, color: 'var(--t-accent-light)', flexShrink: 0 }}>
                          {part._w}×{part._h}×{part._t} mm ({part._qty} عدد)
                        </span>
                      </div>

                      <div style={{ fontSize: 11, color: 'var(--t-text-mute)', display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        <span>متریال: <strong style={{ color: 'var(--t-text-soft)' }}>{part._materialLabel}</strong></span>
                        <span>نوار: <strong style={{ color: 'var(--t-text-soft)' }}>{part._edgeSummaryFa}</strong></span>
                        {part._cncSummaryList?.length > 0 && (
                          <span style={{ color: '#f59e0b', fontWeight: 700 }}>
                            CNC: {part._cncSummaryList.join('، ')}
                          </span>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 4 }}>
                        {(part.canonicalStationCodes || []).map((stCode, stIdx, arr) => (
                          <React.Fragment key={`${stCode}_${stIdx}`}>
                            <span style={stationChip}>
                              {STATION_LABELS_FA[stCode] || stCode}
                            </span>
                            {stIdx < arr.length - 1 && (
                              <span style={{ fontSize: 11, color: 'var(--t-text-faint)' }}>←</span>
                            )}
                          </React.Fragment>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const overlayStyle = {
  position: 'fixed',
  inset: 0,
  zIndex: 1450,
  background: 'rgba(2, 6, 23, 0.72)',
  backdropFilter: 'blur(6px)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 12,
};

const modalStyle = {
  width: 'min(1220px, 96vw)',
  height: 'min(860px, 92vh)',
  background: 'var(--t-bg-modal, var(--t-bg-panel))',
  border: '0.5px solid var(--t-border-strong)',
  borderRadius: 18,
  display: 'flex',
  flexDirection: 'column',
  overflow: 'hidden',
  boxShadow: '0 24px 64px rgba(0, 0, 0, 0.5)',
};

const headerStyle = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 8,
  padding: '10px 14px',
  borderBottom: '0.5px solid var(--t-border)',
  flexWrap: 'wrap',
};

const badgeIconBox = {
  width: 32,
  height: 32,
  borderRadius: 10,
  background: 'var(--t-bg-soft)',
  border: '0.5px solid var(--t-border)',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
};

const tabsBarStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: 4,
  padding: '8px 14px',
  borderBottom: '0.5px solid var(--t-border)',
  background: 'var(--t-bg-deep)',
  overflowX: 'auto',
};

const tabBtnStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  padding: '6px 11px',
  borderRadius: 10,
  border: '1px solid transparent',
  fontSize: 12,
  fontWeight: 700,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
};

const statusBanner = {
  padding: '6px 14px',
  background: 'rgba(16, 185, 129, 0.14)',
  color: '#10b981',
  fontSize: 12,
  fontWeight: 700,
  borderBottom: '0.5px solid rgba(16, 185, 129, 0.3)',
};

const bodySplitStyle = {
  display: 'grid',
  gridTemplateColumns: 'minmax(340px, 44%) minmax(0, 56%)',
  flex: 1,
  minHeight: 0,
  overflow: 'hidden',
};

const previewPaneStyle = {
  padding: 12,
  borderLeft: '0.5px solid var(--t-border)',
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  minHeight: 0,
  background: 'var(--t-bg-panel)',
};

const previewHeaderRow = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 6,
  flexWrap: 'wrap',
};

const segWrap = {
  display: 'inline-flex',
  gap: 2,
  padding: 2,
  borderRadius: 10,
  background: 'var(--t-bg-deep)',
  border: '0.5px solid var(--t-border)',
};

const segBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '4px 8px',
  borderRadius: 8,
  border: 'none',
  fontSize: 11.5,
  fontWeight: 700,
  cursor: 'pointer',
};

const sliderBarStyle = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  padding: '8px 10px',
  borderRadius: 12,
  background: 'var(--t-bg-deep)',
  border: '0.5px solid var(--t-border)',
};

const controlsPaneStyle = {
  padding: 12,
  overflowY: 'auto',
  minHeight: 0,
};

const sectionCol = {
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
};

const higCardBox = {
  padding: 10,
  borderRadius: 14,
  background: 'var(--t-bg-panel)',
  border: '0.5px solid var(--t-border)',
};

const cardTitleRow = {
  display: 'flex',
  alignItems: 'center',
  gap: 5,
  fontSize: 12,
  fontWeight: 800,
  color: 'var(--t-text)',
  marginBottom: 8,
};

const grid2 = { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 };
const grid3 = { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 };

const fieldLbl = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  fontSize: 11.5,
  fontWeight: 700,
  color: 'var(--t-text-mute)',
};

const numInput = {
  width: '100%',
  padding: '5px 8px',
  borderRadius: 8,
  border: '0.5px solid var(--t-border-strong)',
  background: 'var(--t-bg-deep)',
  color: 'var(--t-text)',
  fontSize: 12.5,
  fontWeight: 700,
  fontVariantNumeric: 'tabular-nums',
};

const miniSelect = {
  width: '100%',
  padding: '5px 8px',
  borderRadius: 8,
  border: '0.5px solid var(--t-border-strong)',
  background: 'var(--t-bg-deep)',
  color: 'var(--t-text)',
  fontSize: 11.5,
  fontWeight: 700,
};

const chipBtn = {
  padding: '4px 9px',
  borderRadius: 8,
  border: '0.5px solid var(--t-border)',
  fontSize: 11.5,
  fontWeight: 700,
  cursor: 'pointer',
};

const choiceBtn = {
  padding: '7px 10px',
  borderRadius: 10,
  border: '0.5px solid var(--t-border)',
  fontSize: 11.5,
  fontWeight: 700,
  cursor: 'pointer',
  textAlign: 'center',
};

const cornerCardRow = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  flexWrap: 'wrap',
  padding: '6px 8px',
  borderRadius: 10,
  background: 'var(--t-bg-deep)',
  border: '0.5px solid var(--t-border)',
};

const colorPickerStyle = {
  width: 28,
  height: 24,
  padding: 0,
  border: '0.5px solid var(--t-border)',
  borderRadius: 6,
  cursor: 'pointer',
  background: 'transparent',
};

const edgeBtn = {
  padding: '4px 6px',
  borderRadius: 8,
  border: '1px solid var(--t-border)',
  background: 'var(--t-bg-deep)',
  fontSize: 11,
  fontWeight: 700,
  cursor: 'pointer',
};

const shapeRowStyle = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 8,
  padding: '7px 10px',
  borderRadius: 10,
  background: 'var(--t-bg-panel)',
  border: '0.5px solid var(--t-border)',
};

const delTinyBtn = {
  padding: '4px 7px',
  borderRadius: 8,
  border: '0.5px solid rgba(239, 68, 68, 0.35)',
  background: 'transparent',
  color: '#ef4444',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
};

const kpiRowStyle = {
  display: 'flex',
  justifyContent: 'space-between',
  flexWrap: 'wrap',
  gap: 8,
  padding: '9px 12px',
  borderRadius: 12,
  background: 'var(--t-bg-panel)',
  border: '0.5px solid var(--t-border)',
  fontSize: 12,
  color: 'var(--t-text)',
};

const prodRowStyle = {
  display: 'flex',
  flexDirection: 'column',
  gap: 5,
  padding: '9px 11px',
  borderRadius: 12,
  background: 'var(--t-bg-panel)',
  border: '0.5px solid var(--t-border)',
};

const catBadgeStyle = {
  padding: '2px 7px',
  borderRadius: 9999,
  background: 'rgba(14, 165, 233, 0.14)',
  color: 'var(--t-accent-light)',
  fontSize: 10.5,
  fontWeight: 800,
  flexShrink: 0,
};

const stationChip = {
  padding: '2px 7px',
  borderRadius: 6,
  background: 'var(--t-bg-soft)',
  border: '0.5px solid var(--t-border)',
  color: 'var(--t-text-soft)',
  fontSize: 11,
  fontWeight: 700,
};

const primaryBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  padding: '6px 12px',
  borderRadius: 10,
  border: 'none',
  background: 'var(--t-accent)',
  color: '#fff',
  fontSize: 12,
  fontWeight: 700,
  cursor: 'pointer',
};

const ghostBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  padding: '6px 10px',
  borderRadius: 10,
  border: '0.5px solid var(--t-border-strong)',
  background: 'var(--t-bg-panel)',
  color: 'var(--t-text-soft)',
  fontSize: 12,
  fontWeight: 700,
  cursor: 'pointer',
};

const closeBtnStyle = {
  width: 30,
  height: 30,
  borderRadius: 10,
  border: '0.5px solid var(--t-border-strong)',
  background: 'var(--t-bg-panel)',
  color: 'var(--t-text)',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
};
