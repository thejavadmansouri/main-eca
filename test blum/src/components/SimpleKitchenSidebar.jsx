import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  DoorOpen,
  Download,
  PackageCheck,
  Plus,
  Scissors,
  Sparkles,
  Trash2,
  Boxes,
} from 'lucide-react';
import {
  DOOR_SWING_MODES,
  PLINTH_PRESETS_MM,
  cycleEdgeThicknessMm,
  normalizeEdgeBanding4,
} from '../utils/cabinetToolsEngine';
import { CUTOUT_PANEL_TARGETS } from '../utils/booleanCutoutEngine';
import { CORNER_KEYS, CORNER_LABELS_FA, normalizeRectCorners } from '../utils/cornerCurveEngine';
import { resolveEdgeBandRatePerMeter, useDoorStore } from '../store/useDoorStore';
import { buildUnitFromTemplate } from '../utils/unitTemplateEngine';
import { CURVED_SHAPES, buildCurvedIslandSpec, downloadCurvedIslandDxf } from '../utils/curvedIslandEngine';
import { UNIT_TYPE_TO_TEMPLATE } from '../utils/unitPresets';
import { DOOR_PATTERNS } from '../utils/doorPatterns';
import {
  BACK_TYPE_OPTIONS,
  BASE_MODE_OPTIONS,
  COFFEE_STYLE_OPTIONS,
  HANDLE_STYLE_OPTIONS,
  buildDesignProductionStages,
} from '../utils/designCatalogEngine';
import { DesignRealThumb } from './DesignRealThumb';
import { NumericInput } from './NumericInput';

/**
 * سایدبار واحد و ساده طراحی آشپزخانه:
 *   - وقتی هیچ یونیتی انتخاب نشده: نمایش یکپارچه «طرح‌های آماده» با دسته‌بندی بالا و تامبنیل واقعی
 *   - وقتی یک یونیت انتخاب شده: تنظیمات ساده و ضروری همان یونیت + ذخیره در طرح‌های آماده
 */
export function SimpleKitchenSidebar({
  unit,
  onClearSelection,
  onUpdateUnit,
  onDuplicateUnit,
  onDeleteUnit,
  onRegisterUnit,
  onOpenUnitPopup,
  onOpenTemplatesModal,
  onOpenDesignLibrary,
}) {
  const {
    wallUnits,
    catalogs,
    basePricePerSqm,
    roomConfig,
    hardwareScope,
    designCategories,
    readyDesigns,
    ensureCategoryDesignsLoaded,
    addUnitToCurrentKitchen,
    setActiveUnitEditScope,
    applyCatalogDesign,
    moveWallUnitStep,
    nudgeWallUnitGap,
    addUnitUtility,
    updateUnitUtility,
    removeUnitUtility,
    saveCurrentAsDesign,
    copiedUnitRules,
    copyUnitRules,
    pasteUnitRules,
    adjustUnitFace,
    setUnitDoorSwing,
    updateUnitInterior,
    addUnitCustomSheet,
    removeUnitCustomSheet,
    addUnitPanelCutout,
    removeUnitPanelCutout,
    addUnitHoodChimneyCutout,
    updateUnitEdgeBanding,
    updateUnitCorners,
    updateWallUnitDetails,
  } = useDoorStore();
  const hideHardware = hardwareScope === 'NONE';
  const hasExistingKitchen = Array.isArray(wallUnits) && wallUnits.length > 0;
  const [groupFilter, setGroupFilter] = useState('all');
  const [sidebarQuery, setSidebarQuery] = useState('');
  const [sidebarLimit, setSidebarLimit] = useState(24);
  const [showWorkshopDetails, setShowWorkshopDetails] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [newSheetPosMm, setNewSheetPosMm] = useState(350);
  const [newSheetOrient, setNewSheetOrient] = useState('horizontal');
  const [cutoutPanel, setCutoutPanel] = useState('back');
  const [cutoutShape, setCutoutShape] = useState('rect');
  const [cutoutSizeMm, setCutoutSizeMm] = useState(150);

  useEffect(() => {
    if (groupFilter && groupFilter !== 'all') {
      ensureCategoryDesignsLoaded?.(groupFilter);
    }
  }, [groupFilter, ensureCategoryDesignsLoaded]);

  const isCurved = unit?.unitType === 'curved_island' || Boolean(unit?.curvedConfig);
  const templateId = unit?.templateId || UNIT_TYPE_TO_TEMPLATE[unit?.unitType] || 'ut_base_standard';

  const unitAnalysis = useMemo(() => {
    if (!unit) return null;
    try {
      if (isCurved) {
        return buildCurvedIslandSpec(
          {
            ...unit.curvedConfig,
            length: unit.width || unit.curvedConfig?.length || 2200,
            depth: unit.depth || unit.curvedConfig?.depth || 950,
            height: unit.height || unit.curvedConfig?.height || 900,
            title: unit.title,
          },
          catalogs
        );
      }
      return buildUnitFromTemplate(templateId, unit, catalogs);
    } catch {
      return null;
    }
  }, [unit, isCurved, templateId, catalogs]);

  const unitProduction = useMemo(() => {
    if (!unit) return null;
    try {
      return buildDesignProductionStages(
        {
          id: unit.id || 'sel_unit',
          scope: 'unit',
          title: unit.title,
          baseMode: unit.baseMode,
          backType: unit.backType,
          unitSpec: unit,
        },
        catalogs
      );
    } catch {
      return null;
    }
  }, [unit, catalogs]);

  // حالت ۱: نمایش خلوت و یکپارچه «طرح‌های آماده» با منوی دسته‌بندی تک‌ردیفه و رندر صفحه‌بندی‌شده
  if (!unit || !unitAnalysis) {
    const cats = Array.isArray(designCategories) ? designCategories : [];
    const designs = Array.isArray(readyDesigns) ? readyDesigns : [];
    const activeGroup = groupFilter === 'all' || cats.some((c) => c.id === groupFilter) ? groupFilter : 'all';
    const q = sidebarQuery.trim().toLowerCase();
    const visibleDesigns = designs.filter((d) => {
      if (activeGroup !== 'all' && d.categoryId !== activeGroup) return false;
      if (!q) return true;
      return (
        (d.title || '').toLowerCase().includes(q) ||
        (d.code || '').toLowerCase().includes(q) ||
        (d.productionShort || '').toLowerCase().includes(q)
      );
    });
    const shownDesigns = visibleDesigns.slice(0, sidebarLimit);

    return (
      <aside className="studio-sidebar" style={sidebarWrap} dir="rtl">
        <div className="studio-sidebar-header" style={sidebarHeader}>
          {onOpenDesignLibrary && (
            <button
              type="button"
              onClick={() => onOpenDesignLibrary(activeGroup === 'all' ? 'base_kitchen' : activeGroup)}
              className="studio-sidebar-add-btn"
              style={prominentAddUnitBtn}
            >
              <Plus size={13} />
              <span>افزودن یونیت جدید به این آشپزخانه</span>
            </button>
          )}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginTop: onOpenDesignLibrary ? 8 : 0 }}>
            <h4 style={{ margin: 0, fontSize: 13.5, fontWeight: 800, color: 'var(--t-text)' }}>
              طرح‌های آماده
            </h4>
            {onOpenDesignLibrary && (
              <button
                type="button"
                onClick={() => onOpenDesignLibrary(activeGroup === 'all' ? (cats[0]?.id || 'coffee_bar') : activeGroup)}
                style={{
                  padding: '4px 10px',
                  borderRadius: 7,
                  border: '1px solid var(--t-accent)',
                  background: 'var(--t-bg-deep)',
                  color: 'var(--t-accent)',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                کتابخانه کامل ◀
              </button>
            )}
          </div>

          <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
            <select
              value={activeGroup}
              onChange={(e) => {
                setGroupFilter(e.target.value);
                setSidebarLimit(24);
              }}
              style={{
                flex: 1,
                padding: '6px 8px',
                borderRadius: 7,
                border: '1px solid var(--t-border-strong)',
                background: 'var(--t-bg-deep)',
                color: 'var(--t-text)',
                fontSize: 11.5,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <option value="all">همه دسته‌ها ({designs.length})</option>
              {cats.map((c) => {
                const count = designs.filter((d) => d.categoryId === c.id).length;
                return (
                  <option key={c.id} value={c.id}>
                    {c.label} ({count})
                  </option>
                );
              })}
            </select>
            <span style={{ fontSize: 10.5, color: 'var(--t-text-faint)', whiteSpace: 'nowrap' }}>
              {visibleDesigns.length} طرح
            </span>
          </div>

          <input
            type="text"
            placeholder="جستجو بر اساس نام، کد یا مرحله..."
            value={sidebarQuery}
            onChange={(e) => {
              setSidebarQuery(e.target.value);
              setSidebarLimit(24);
            }}
            style={{
              marginTop: 6,
              width: '100%',
              boxSizing: 'border-box',
              padding: '5px 8px',
              borderRadius: 6,
              border: '1px solid var(--t-border)',
              background: 'var(--t-bg-deep)',
              color: 'var(--t-text)',
              fontSize: 11,
            }}
          />
        </div>

        <div className="studio-sidebar-grid" style={catalogGrid}>
          {shownDesigns.map((d) => (
            <button
              key={d.id}
              type="button"
              className="studio-sidebar-card"
              onClick={() => {
                if (hasExistingKitchen && d.scope !== 'kitchen' && typeof addUnitToCurrentKitchen === 'function') {
                  addUnitToCurrentKitchen(d);
                } else {
                  applyCatalogDesign(d, { replaceKitchen: d.scope === 'kitchen' });
                }
              }}
              style={productCard}
            >
              <DesignRealThumb design={d} height={74} radius={6} />
              <strong
                style={{
                  fontSize: 11,
                  color: 'var(--t-text)',
                  lineHeight: 1.35,
                  marginTop: 5,
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                }}
              >
                {d.title}
              </strong>
              <span style={{ fontSize: 9.5, color: 'var(--t-text-faint)', marginTop: 2 }} dir="ltr">
                {Math.round(d.width || 800)}×{Math.round(d.height || 850)} mm • {d.stageCount || 4} مرحله
              </span>
            </button>
          ))}
          {visibleDesigns.length > sidebarLimit && (
            <button
              type="button"
              onClick={() => setSidebarLimit((n) => n + 24)}
              style={{
                gridColumn: '1 / -1',
                padding: '7px 10px',
                borderRadius: 7,
                border: '1px solid var(--t-border-strong)',
                background: 'var(--t-bg-deep)',
                color: 'var(--t-accent)',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              نمایش ۲۴ طرح دیگر (باقی‌مانده: {visibleDesigns.length - sidebarLimit})
            </button>
          )}
        </div>

        {onOpenTemplatesModal && (
          <div className="studio-sidebar-footer" style={{ ...footerBox, flexShrink: 0 }}>
            <button type="button" onClick={onOpenTemplatesModal} style={secondaryBtn}>
              <Boxes size={14} />
              <span>سایر قالب‌های نجاری...</span>
            </button>
          </div>
        )}
      </aside>
    );
  }

  // حالت ۲: ویرایش ساده یونیت انتخاب‌شده
  const update = (patch) => onUpdateUnit?.(unit.id, patch);
  const updateCurved = (patch) =>
    update({
      ...(patch.length != null ? { width: patch.length } : {}),
      ...(patch.depth != null ? { depth: patch.depth } : {}),
      ...(patch.height != null ? { height: patch.height } : {}),
      curvedConfig: { ...(unit.curvedConfig || {}), ...patch },
    });

  const hwCost = hideHardware ? 0 : (unitAnalysis.hardwareList || []).reduce((a, h) => a + h.qty * h.price, 0);
  let estimatedPrice = 0;
  if (isCurved) {
    estimatedPrice = Math.round((unitAnalysis.totals.areaM2 || 0) * basePricePerSqm * 1.25 + hwCost);
  } else {
    const matById = new Map((catalogs.materials || []).map((m) => [m.id, m]));
    let matCost = 0;
    Object.entries(unitAnalysis.totals.byMaterial || {}).forEach(([matId, m2]) => {
      const mat = matById.get(matId);
      matCost += m2 * (mat?.pricePerSqm || basePricePerSqm);
    });
    const bandRate = resolveEdgeBandRatePerMeter(unit, catalogs, 18000);
    estimatedPrice = Math.round(matCost + (unitAnalysis.totals.pvcMeters || 0) * bandRate + hwCost);
  }

  const uType = unit.unitType || 'base_standard';

  const handleSave = () => {
    onRegisterUnit?.(unit, templateId);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1800);
  };

  return (
    <aside className="studio-sidebar" style={sidebarWrap} dir="rtl">
      {/* دکمه برجسته همیشگی برای افزودن یونیت جدید به همین آشپزخانه */}
      {onOpenDesignLibrary && (
        <div className="studio-sidebar-header" style={{ padding: '8px 10px 6px', background: 'var(--t-bg-panel)', borderBottom: '1px solid var(--t-border)' }}>
          <button
            type="button"
            onClick={() => onOpenDesignLibrary('base_kitchen')}
            className="studio-sidebar-add-btn"
            style={prominentAddUnitBtn}
          >
            <Plus size={13} />
            <span>افزودن یونیت جدید به این آشپزخانه</span>
          </button>
        </div>
      )}

      {/* نوار بازگشت به کاتالوگ + ویرایش درب + تکثیر و حذف */}
      <div style={editTopNav}>
        <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
          <button type="button" onClick={onClearSelection} style={backBtn}>
            <ArrowRight size={13} />
            <span>طرح‌ها</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveUnitEditScope?.('door')}
            style={doorEditSwitchBtn}
            title="ویرایش اختصاصی طرح، رنگ و متریال درب این یونیت"
          >
            <DoorOpen size={12} />
            <span>ویرایش درب</span>
          </button>
          {typeof onOpenUnitPopup === 'function' && (
            <button
              type="button"
              onClick={() => onOpenUnitPopup(unit.id)}
              style={livePopupBtn}
              title="باز کردن پنجره زنده ۳D + ویرایش ۶ ضلع + شکل CNC + مراحل تولید"
            >
              <Sparkles size={12} />
              <span>پاپ‌آپ زنده (۳D+CNC)</span>
            </button>
          )}
        </div>
        <div style={{ display: 'flex', gap: 4 }}>
          <button type="button" onClick={() => onDuplicateUnit?.(unit.id)} style={miniIconBtn} title="تکثیر">
            <Copy size={13} />
          </button>
          <button
            type="button"
            onClick={() => onDeleteUnit?.(unit.id)}
            style={{ ...miniIconBtn, color: 'var(--t-danger-light)' }}
            title="حذف"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      {/* کارت محصول انتخابی با پیش‌نمایش زنده واقعی */}
      <div style={selectedHero}>
        <DesignRealThumb
          design={{ scope: 'unit', title: unit.title || unitAnalysis.label, unitSpec: unit }}
          width={76}
          height={56}
          radius={7}
        />
        <div style={{ flex: 1, minWidth: 0 }}>
          <h4 style={{ margin: 0, fontSize: 13, fontWeight: 800, color: 'var(--t-text)' }}>
            {unit.title || unitAnalysis.label}
          </h4>
          <div style={{ fontSize: 11, color: 'var(--t-accent)', fontWeight: 700, marginTop: 2 }}>
            {estimatedPrice.toLocaleString('fa-IR')} تومان
          </div>
          <div style={{ fontSize: 10, color: 'var(--t-text-faint)' }}>
            {unitAnalysis.totals.pieceCount} قطعه • {unitAnalysis.totals.areaM2} m²
          </div>
        </div>
      </div>

      {/* تنظیمات ساده و ضروری */}
      <div style={scrollArea}>
        {unit.category !== 'island' && (
          <div className="studio-sidebar-section" style={sectionBox}>
            <div style={boxTitle}>جایگاه یونیت روی دیوار</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5, marginBottom: 6 }}>
              <button
                type="button"
                onClick={() => moveWallUnitStep(unit.id, 1)}
                style={moveStepBtn}
              >
                <ArrowRight size={12} />
                <span>حرکت به راست</span>
              </button>
              <button
                type="button"
                onClick={() => moveWallUnitStep(unit.id, -1)}
                style={moveStepBtn}
              >
                <ArrowLeft size={12} />
                <span>حرکت به چپ</span>
              </button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11, color: 'var(--t-text-mute)', gap: 4 }}>
              <span>فاصله از یونیت کناری: <strong style={{ color: 'var(--t-text)' }}>{Math.round(unit.gapBeforeMm || 0)} mm</strong></span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <NumericInput
                  min={0}
                  max={10000}
                  step={10}
                  value={Math.round(unit.gapBeforeMm || 0)}
                  onChange={(val) => update({ gapBeforeMm: val })}
                  style={{ ...numInput, width: 64, padding: '2px 4px', fontSize: 10.5 }}
                  title="فاصله دقیق (میلی‌متر)"
                />
                <button
                  type="button"
                  onClick={() => nudgeWallUnitGap(unit.id, -50)}
                  style={gapMiniBtn}
                >
                  -۵۰mm
                </button>
                <button
                  type="button"
                  onClick={() => nudgeWallUnitGap(unit.id, 50)}
                  style={gapMiniBtn}
                >
                  +۵۰mm
                </button>
              </div>
            </div>
            {roomConfig.shape !== 'straight' && (() => {
              const wallOptions = [
                { id: 'back', label: 'دیوار پشت' },
                { id: 'left', label: 'دیوار چپ' },
                ...(roomConfig.shape === 'u_shape' || unit.wallSide === 'right'
                  ? [{ id: 'right', label: 'دیوار راست' }]
                  : []),
              ];
              return (
                <div style={{ display: 'grid', gridTemplateColumns: `repeat(${wallOptions.length}, 1fr)`, gap: 4, marginTop: 6 }}>
                  {wallOptions.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => update({ wallSide: w.id })}
                      style={{
                        borderRadius: 6,
                        border: '1px solid var(--t-border)',
                        fontWeight: 700,
                        cursor: 'pointer',
                        fontSize: 10,
                        padding: '4px 6px',
                        background: (unit.wallSide || 'back') === w.id ? 'var(--t-accent)' : 'var(--t-bg-deep)',
                        color: (unit.wallSide || 'back') === w.id ? '#fff' : 'var(--t-text-mute)',
                      }}
                    >
                      {w.label}
                    </button>
                  ))}
                </div>
              );
            })()}
          </div>
        )}

        <div className="studio-sidebar-section" style={sectionBox}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4, marginBottom: 6 }}>
            <span style={boxTitle}>کپی و انتقال قوانین (Copy / Paste Rules)</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
            <button
              type="button"
              onClick={() => copyUnitRules?.(unit.id)}
              style={moveStepBtn}
            >
              <Copy size={12} />
              <span>کپی قوانین</span>
            </button>
            <button
              type="button"
              disabled={!copiedUnitRules}
              onClick={() => copiedUnitRules && pasteUnitRules?.([unit.id])}
              style={{ ...moveStepBtn, opacity: copiedUnitRules ? 1 : 0.45 }}
            >
              <ClipboardPaste size={12} />
              <span>اعمال قوانین</span>
            </button>
          </div>
        </div>

        {/* ارتفاع پایه مستقیم (۰ چسبیده به کف، ۵۰، ۱۰۰، ۱۴۰ یا دلخواه) */}
        {unit.category !== 'wall' && (
          <div className="studio-sidebar-section" style={sectionBox}>
            <div style={boxTitle}>ارتفاع پایه (mm)</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 6 }}>
              {PLINTH_PRESETS_MM.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => updateWallUnitDetails?.(unit.id, { plinthHeightMm: p })}
                  style={{
                    ...gapMiniBtn,
                    background: Number(unit.plinthHeightMm ?? 100) === p ? 'var(--t-accent)' : 'var(--t-bg-deep)',
                    color: Number(unit.plinthHeightMm ?? 100) === p ? '#fff' : 'var(--t-text)',
                  }}
                >
                  {p === 0 ? '۰ (کف)' : `${p}`}
                </button>
              ))}
              <NumericInput
                min={0}
                max={300}
                step={10}
                value={Math.round(unit.plinthHeightMm ?? 100)}
                onChange={(val) => updateWallUnitDetails?.(unit.id, { plinthHeightMm: val })}
                style={{ ...numInput, width: 58, padding: '2px 4px', fontSize: 10.5 }}
                title="ارتفاع پایه دلخواه (mm)"
              />
            </div>
          </div>
        )}

        {/* تنظیم ۴ وجه و سوییچر سریع بازشوی درب داخل آشپزخانه */}
        <div className="studio-sidebar-section" style={sectionBox}>
          <div style={boxTitle}>تنظیم سریع ۴ وجه (چپ / راست / بالا / پایین)</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 4, marginBottom: 8 }}>
            {[
              { face: 'left', label: 'چپ' },
              { face: 'right', label: 'راست' },
              { face: 'top', label: 'بالا/سقف' },
              { face: 'bottom', label: 'پایین/کف' },
            ].map((f) => (
              <div key={f.face} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 3, background: 'var(--t-bg-deep)', padding: '3px 5px', borderRadius: 6 }}>
                <span style={{ fontSize: 10, color: 'var(--t-text-mute)' }}>{f.label}</span>
                <div style={{ display: 'inline-flex', gap: 2 }}>
                  <button type="button" style={gapMiniBtn} onClick={() => adjustUnitFace?.(unit.id, f.face, -50, 'delta')}>-۵۰</button>
                  <button type="button" style={gapMiniBtn} onClick={() => adjustUnitFace?.(unit.id, f.face, 50, 'delta')}>+۵۰</button>
                </div>
              </div>
            ))}
          </div>

          <div style={boxTitle}>بازشوی سریع درب روی یونیت</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {DOOR_SWING_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setUnitDoorSwing?.(unit.id, m.id)}
                style={{
                  ...gapMiniBtn,
                  background: (unit.doorSwing || unit.hingeSide) === m.id ? 'var(--t-accent)' : 'var(--t-bg-deep)',
                  color: (unit.doorSwing || unit.hingeSide) === m.id ? '#fff' : 'var(--t-text)',
                }}
              >
                {m.id === 'left' ? 'چپ' : m.id === 'right' ? 'راست' : m.id === 'double' ? 'دودرب' : m.id === 'lift_blum' ? 'جکی بلوم' : 'پمپی'}
              </button>
            ))}
          </div>
        </div>

        {/* مدیریت کامل قفسه‌ها، ورق/جداکننده داخلی، نوارلبه ۴ طرف و سوراخ/حجم منفی */}
        <div className="studio-sidebar-section" style={sectionBox}>
          <div style={boxTitle}>قفسه‌ها، ورق داخلی و نوارلبه ۴ وجه</div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 6 }}>
            <span style={{ fontSize: 11, color: 'var(--t-text-mute)' }}>تعداد قفسه / طبقه:</span>
            <NumericInput
              min={0}
              max={8}
              step={1}
              value={Math.round(unit.shelvesCount ?? 1)}
              onChange={(val) => updateUnitInterior?.(unit.id, { shelvesCount: val })}
              style={{ ...numInput, width: 56, padding: '2px 5px' }}
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 6, flexWrap: 'wrap' }}>
            <select
              value={newSheetOrient}
              onChange={(e) => setNewSheetOrient(e.target.value)}
              style={{ ...numInput, width: 'auto', padding: '2px 4px', fontSize: 10 }}
            >
              <option value="horizontal">طبقه افقی</option>
              <option value="vertical">جداکننده عمودی</option>
            </select>
            <NumericInput
              min={20}
              max={2400}
              step={10}
              value={newSheetPosMm}
              onChange={setNewSheetPosMm}
              style={{ ...numInput, width: 58, padding: '2px 4px', fontSize: 10 }}
              title="موقعیت ورق داخل یونیت (mm)"
            />
            <button
              type="button"
              style={gapMiniBtn}
              onClick={() => addUnitCustomSheet?.(unit.id, { orientation: newSheetOrient, positionMm: newSheetPosMm })}
            >
              + ورق داخلی
            </button>
          </div>
          {(unit.interiorConfig?.customSheets || []).length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginBottom: 6 }}>
              {unit.interiorConfig.customSheets.map((cs) => (
                <div key={cs.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 10, background: 'var(--t-bg-deep)', padding: '3px 6px', borderRadius: 5 }}>
                  <span>{cs.label} ({cs.positionMm}mm)</span>
                  <button type="button" style={{ border: 'none', background: 'transparent', color: '#ef4444', cursor: 'pointer' }} onClick={() => removeUnitCustomSheet?.(unit.id, cs.id)}>✕</button>
                </div>
              ))}
            </div>
          )}

          {/* نوارلبه دیداری ۴ لبه */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
            {(['top', 'right', 'bottom', 'left']).map((sk) => {
              const eb = normalizeEdgeBanding4(unit.edgeBanding);
              const names = { top: 'بالا', right: 'راست', bottom: 'پایین', left: 'چپ' };
              const val = eb[sk];
              return (
                <button
                  key={sk}
                  type="button"
                  style={{
                    ...gapMiniBtn,
                    background: val === 2 ? 'var(--t-accent)' : 'var(--t-bg-deep)',
                    color: val === 2 ? '#fff' : 'var(--t-text)',
                  }}
                  onClick={() => updateUnitEdgeBanding?.(unit.id, { [sk]: cycleEdgeThicknessMm(val) })}
                >
                  نوار {names[sk]}: {val === 0 ? '۰' : `${val}mm`}
                </button>
              );
            })}
          </div>

          {/* سوراخ‌کاری روی تک‌تک ورق‌ها و کِرو گوشه */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center', marginBottom: 6 }}>
            <select value={cutoutPanel} onChange={(e) => setCutoutPanel(e.target.value)} style={{ ...numInput, width: 'auto', padding: '2px 4px', fontSize: 10 }}>
              {CUTOUT_PANEL_TARGETS.map((t) => <option key={t.id} value={t.id}>{t.labelFa}</option>)}
            </select>
            <select value={cutoutShape} onChange={(e) => setCutoutShape(e.target.value)} style={{ ...numInput, width: 'auto', padding: '2px 4px', fontSize: 10 }}>
              <option value="rect">مستطیل</option>
              <option value="circle">دایره</option>
            </select>
            <NumericInput min={20} max={1200} step={10} value={cutoutSizeMm} onChange={setCutoutSizeMm} style={{ ...numInput, width: 52, padding: '2px 4px', fontSize: 10 }} />
            <button
              type="button"
              style={gapMiniBtn}
              onClick={() => addUnitPanelCutout?.(unit.id, { targetPanel: cutoutPanel, shape: cutoutShape, widthMm: cutoutSizeMm, heightMm: cutoutSizeMm, diameterMm: cutoutSizeMm })}
            >
              <Scissors size={11} /> + سوراخ
            </button>
            <button
              type="button"
              style={gapMiniBtn}
              onClick={() => addUnitHoodChimneyCutout?.(unit.id)}
            >
              + دودکش هود
            </button>
          </div>
          {(unit.panelCutouts || []).length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginBottom: 6 }}>
              {unit.panelCutouts.map((c) => (
                <div key={c.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 10, background: 'var(--t-bg-deep)', padding: '3px 6px', borderRadius: 5 }}>
                  <span>{c.label} ({c.targetPanel}: {c.shape === 'circle' ? `⌀${c.diameterMm}` : `${c.widthMm}×${c.heightMm}`})</span>
                  <button type="button" style={{ border: 'none', background: 'transparent', color: '#ef4444', cursor: 'pointer' }} onClick={() => removeUnitPanelCutout?.(unit.id, c.id)}>✕</button>
                </div>
              ))}
            </div>
          )}

          {/* کِرو سریع کنج‌ها */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {CORNER_KEYS.map((ck) => {
              const targetKey = unit.category === 'island' ? 'islandCorners' : 'doorCorners';
              const cur = normalizeRectCorners(unit[targetKey])[ck];
              const isCurvedCorner = cur?.type !== 'square';
              return (
                <button
                  key={ck}
                  type="button"
                  style={{
                    ...gapMiniBtn,
                    background: isCurvedCorner ? 'var(--t-accent)' : 'var(--t-bg-deep)',
                    color: isCurvedCorner ? '#fff' : 'var(--t-text)',
                  }}
                  onClick={() =>
                    updateUnitCorners?.(unit.id, targetKey, {
                      [ck]: isCurvedCorner
                        ? { type: 'square', radiusMm: 0, curveStartMm: 0 }
                        : { type: 'fillet', radiusMm: 120, curveStartMm: 40 },
                    })
                  }
                >
                  {CORNER_LABELS_FA[ck]}: {isCurvedCorner ? `R${cur.radiusMm}` : '۹۰°'}
                </button>
              );
            })}
          </div>
        </div>

        <div className="studio-sidebar-section" style={sectionBox}>
          <div style={boxTitle}>
            ابعاد ({Math.round(unit.width || 800)} × {Math.round(unit.height || 850)} × {Math.round(unit.depth || 560)} mm)
          </div>
          <div style={grid3}>
            <label style={fieldCol}>
              <span style={lbl}>عرض (mm)</span>
              <NumericInput
                step={10}
                min={50}
                max={10000}
                value={unit.width || 800}
                onChange={(val) => {
                  if (isCurved) updateCurved({ length: val });
                  else update({ width: val });
                }}
                style={numInput}
              />
            </label>
            <label style={fieldCol}>
              <span style={lbl}>ارتفاع (mm)</span>
              <NumericInput
                step={10}
                min={100}
                max={5000}
                value={unit.height || 850}
                onChange={(val) => {
                  if (isCurved) updateCurved({ height: val });
                  else update({ height: val });
                }}
                style={numInput}
              />
            </label>
            <label style={fieldCol}>
              <span style={lbl}>عمق (mm)</span>
              <NumericInput
                step={10}
                min={50}
                max={3000}
                value={unit.depth || 560}
                onChange={(val) => {
                  if (isCurved) updateCurved({ depth: val });
                  else update({ depth: val });
                }}
                style={numInput}
              />
            </label>
          </div>
          <div style={{ marginTop: 6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--t-text-mute)', marginBottom: 2 }}>
              <span>تغییر سریع ارتفاع یونیت</span>
              <strong style={{ color: 'var(--t-text)' }}>{Math.round(unit.height || 850)} mm</strong>
            </div>
            <input
              type="range"
              min={250}
              max={2600}
              step={10}
              value={Math.min(2600, Math.max(250, Number(unit.height || 850)))}
              onChange={(e) => {
                const val = Math.max(250, +e.target.value || 250);
                if (isCurved) updateCurved({ height: val });
                else update({ height: val });
              }}
              style={{ width: '100%', accentColor: 'var(--t-accent)' }}
            />
          </div>
        </div>

        {/* متریال و دیوار */}
        <div className="studio-sidebar-section" style={sectionBox}>
          <div style={boxTitle}>متریال و موقعیت</div>
          <div style={grid2}>
            <label style={fieldCol}>
              <span style={lbl}>متریال نما / درب</span>
              <select
                value={unit.doorMaterialId || 'oak_18'}
                onChange={(e) => update({ doorMaterialId: e.target.value })}
                style={select}
              >
                {(catalogs.materials || [])
                  .filter((m) => m.id !== 'fiber_4')
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
              </select>
            </label>
            <label style={fieldCol}>
              <span style={lbl}>متریال بدنه (کارکاس)</span>
              <select
                value={unit.carcassMaterialId || 'white_16'}
                onChange={(e) => update({ carcassMaterialId: e.target.value })}
                style={select}
              >
                {(catalogs.materials || [])
                  .filter((m) => m.id !== 'fiber_4')
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
              </select>
            </label>
          </div>
          <div style={{ marginTop: 6 }}>
            {unit.category !== 'island' ? (
              <label style={fieldCol}>
                <span style={lbl}>دیوار قرارگیری (L/U)</span>
                <select
                  value={unit.wallSide || 'back'}
                  onChange={(e) => update({ wallSide: e.target.value })}
                  style={select}
                >
                  <option value="back">دیوار اصلی (پشت)</option>
                  <option value="left">دیوار چپ (۹۰°)</option>
                  <option value="right">دیوار راست (۹۰°)</option>
                </select>
              </label>
            ) : (
              <label style={fieldCol}>
                <span style={lbl}>سنگ صفحه جزیره</span>
                <select
                  value={unit.countertopMaterialId || unit.curvedConfig?.countertopMaterialId || 'marble_black'}
                  onChange={(e) =>
                    isCurved
                      ? updateCurved({ countertopMaterialId: e.target.value })
                      : update({ countertopMaterialId: e.target.value })
                  }
                  style={select}
                >
                  <option value="marble_black">مرمر مشکی رگه‌دار</option>
                  <option value="quartz_white">کوارتز سفید رگه‌طلایی</option>
                  <option value="white_16">صفحه سفید ۳۲ میل</option>
                </select>
              </label>
            )}
          </div>

          {!isCurved && (
            <div style={{ ...(hideHardware ? { display: 'grid', gridTemplateColumns: '1fr', gap: 6 } : grid2), marginTop: 6 }}>
              <label style={fieldCol}>
                <span style={lbl}>طرح درب</span>
                <select
                  value={unit.doorStyle || 'flat'}
                  onChange={(e) => update({ doorStyle: e.target.value })}
                  style={select}
                >
                  {Object.values(DOOR_PATTERNS).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
              {!hideHardware && (
                <label style={fieldCol}>
                  <span style={lbl}>دستگیره</span>
                  <select
                    value={unit.handleStyle || 'bar'}
                    onChange={(e) => update({ handleStyle: e.target.value })}
                    style={select}
                  >
                    {HANDLE_STYLE_OPTIONS.map((h) => (
                      <option key={h.id} value={h.id}>{h.label}</option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}

          {uType === 'coffee_bar' && (
            <label style={{ ...fieldCol, marginTop: 6 }}>
              <span style={lbl}>مدل و ظاهر کافی‌بار</span>
              <select
                value={unit.coffeeStyle || 'modern_liner'}
                onChange={(e) => update({ coffeeStyle: e.target.value })}
                style={select}
              >
                {COFFEE_STYLE_OPTIONS.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
            </label>
          )}
        </div>

        {/* ساختار پشت کابینت و نوع پایه/پاخور */}
        <div className="studio-sidebar-section" style={sectionBox}>
          <div style={boxTitle}>ساختار پشت و پایین کابینت</div>
          <label style={fieldCol}>
            <span style={lbl}>جنس پشت کابینت</span>
            <select
              value={unit.backType || 'fiber_4'}
              onChange={(e) => update({ backType: e.target.value })}
              style={select}
            >
              {BACK_TYPE_OPTIONS.map((b) => (
                <option key={b.id} value={b.id}>{b.label}</option>
              ))}
            </select>
          </label>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 6, fontSize: 10.5, color: 'var(--t-text-mute)' }}>
            <span>فضای خالی پشت (عبور لوله): <strong style={{ color: 'var(--t-text)' }}>{Math.round(unit.serviceVoidMm || 0)} mm</strong></span>
            <div style={{ display: 'flex', gap: 3 }}>
              <button
                type="button"
                onClick={() => update({ serviceVoidMm: Math.max(0, (unit.serviceVoidMm || 0) - 10) })}
                style={gapMiniBtn}
              >
                -۱۰mm
              </button>
              <button
                type="button"
                onClick={() => update({ serviceVoidMm: Math.min(80, (unit.serviceVoidMm || 0) + 10) })}
                style={gapMiniBtn}
              >
                +۱۰mm
              </button>
            </div>
          </div>

          {unit.category !== 'wall' && (
            <label style={{ ...fieldCol, marginTop: 6 }}>
              <span style={lbl}>پایه و پایین کابینت</span>
              <select
                value={unit.baseMode || 'legs_plinth'}
                onChange={(e) =>
                  update({
                    baseMode: e.target.value,
                    plinthHeight:
                      e.target.value === 'full_floor' || e.target.value === 'floating'
                        ? 0
                        : e.target.value === 'exposed_legs'
                          ? 140
                          : 100,
                  })
                }
                style={select}
              >
                {BASE_MODE_OPTIONS.map((bm) => (
                  <option key={bm.id} value={bm.id}>{bm.label}</option>
                ))}
              </select>
            </label>
          )}
        </div>

        {/* موانع اجرایی پشت یونیت (لوله گاز، لوله آب، ستون، کلید پریز) */}
        <div className="studio-sidebar-section" style={sectionBox}>
          <div style={boxTitle}>عبور لوله گاز، آب، ستون و پریز</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
            {[
              { kind: 'gas_pipe', label: '+ گاز' },
              { kind: 'water_pipe', label: '+ آب' },
              { kind: 'pillar', label: '+ ستون' },
              { kind: 'outlet', label: '+ پریز' },
            ].map((btn) => (
              <button
                key={btn.kind}
                type="button"
                onClick={() => addUnitUtility(unit.id, btn.kind)}
                style={{ ...gapMiniBtn, padding: '4px 3px', textAlign: 'center' }}
              >
                {btn.label}
              </button>
            ))}
          </div>

          {(unit.utilities || []).length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginTop: 7 }}>
              {(unit.utilities || []).map((ut, idx) => {
                const lblMap = { gas_pipe: 'لوله گاز', water_pipe: 'لوله آب', pillar: 'ستون', outlet: 'کلید/پریز' };
                return (
                  <div
                    key={ut.id}
                    style={{
                      padding: '5px 7px',
                      borderRadius: 6,
                      background: 'var(--t-bg-deep)',
                      border: '1px solid var(--t-border)',
                      fontSize: 10.5,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                      <strong style={{ color: 'var(--t-text)' }}>{lblMap[ut.kind] || 'مانع'} #{idx + 1}</strong>
                      <div style={{ display: 'flex', gap: 4 }}>
                        {ut.kind !== 'pillar' && ut.kind !== 'outlet' && (
                          <button
                            type="button"
                            onClick={() => updateUnitUtility(unit.id, ut.id, { orient: ut.orient === 'horizontal' ? 'vertical' : 'horizontal' })}
                            style={gapMiniBtn}
                          >
                            {ut.orient === 'horizontal' ? 'افقی' : 'عمودی'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => removeUnitUtility(unit.id, ut.id)}
                          style={{ ...gapMiniBtn, color: 'var(--t-danger-light)' }}
                        >
                          حذف
                        </button>
                      </div>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4, color: 'var(--t-text-mute)' }}>
                      <span>از چپ (mm):</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                        <button
                          type="button"
                          onClick={() => updateUnitUtility(unit.id, ut.id, { offsetFromLeftMm: Math.max(0, (ut.offsetFromLeftMm || 0) - 50) })}
                          style={gapMiniBtn}
                          aria-label="جابه‌جایی به چپ"
                        >
                          <ArrowLeft size={11} />
                        </button>
                        <NumericInput
                          min={0}
                          max={Math.max(5000, (unit.width || 800) - 20)}
                          step={10}
                          value={Math.round(ut.offsetFromLeftMm || 0)}
                          onChange={(val) => updateUnitUtility(unit.id, ut.id, { offsetFromLeftMm: val })}
                          style={{ ...numInput, width: 52, padding: '1px 3px', fontSize: 10 }}
                        />
                        <button
                          type="button"
                          onClick={() => updateUnitUtility(unit.id, ut.id, { offsetFromLeftMm: Math.min((unit.width || 800) - 40, (ut.offsetFromLeftMm || 0) + 50) })}
                          style={gapMiniBtn}
                          aria-label="جابه‌جایی به راست"
                        >
                          <ArrowRight size={11} />
                        </button>
                        <NumericInput
                          min={10}
                          max={1500}
                          step={10}
                          value={Math.round(ut.sizeMm || 40)}
                          onChange={(val) => updateUnitUtility(unit.id, ut.id, { sizeMm: val })}
                          style={{ ...numInput, width: 46, padding: '1px 3px', fontSize: 10 }}
                          title="عرض/قطر برش (mm)"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* تنظیمات اختصاصی جزیره هلالی */}
        {isCurved && (
          <div className="studio-sidebar-section" style={{ ...sectionBox, borderColor: 'var(--t-accent)' }}>
            <div style={{ ...boxTitle, color: 'var(--t-accent)', display: 'flex', alignItems: 'center', gap: 4 }}>
              <Sparkles size={12} />
              <span>فرم و ساخت جزیره هلالی</span>
            </div>
            <div style={grid2}>
              <label style={fieldCol}>
                <span style={lbl}>فرم قوس</span>
                <select
                  value={unit.curvedConfig?.shapeType || 'capsule'}
                  onChange={(e) => updateCurved({ shapeType: e.target.value })}
                  style={select}
                >
                  {CURVED_SHAPES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <label style={fieldCol}>
                <span style={lbl}>نمای بدنه خم</span>
                <select
                  value={unit.curvedConfig?.skinMethod || 'kerf_mdf'}
                  onChange={(e) => updateCurved({ skinMethod: e.target.value })}
                  style={select}
                >
                  <option value="kerf_mdf">شیاردار CNC Kerf</option>
                  <option value="fluted_slats">کرکره‌ای (Fluted)</option>
                </select>
              </label>
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 8, fontSize: 11 }}>
              <label style={checkLbl}>
                <input
                  type="checkbox"
                  checked={Boolean(unit.curvedConfig?.hasWaterfallSide)}
                  onChange={(e) => updateCurved({ hasWaterfallSide: e.target.checked })}
                />
                <span>آبشاری بغل ۴۵°</span>
              </label>
              <label style={checkLbl}>
                <input
                  type="checkbox"
                  checked={unit.curvedConfig?.hasToeKickLed !== false}
                  onChange={(e) => updateCurved({ hasToeKickLed: e.target.checked })}
                />
                <span>نور پاخور LED</span>
              </label>
            </div>
            <button
              type="button"
              onClick={() => downloadCurvedIslandDxf(unitAnalysis.config, catalogs)}
              style={dxfMiniBtn}
            >
              <Download size={12} />
              <span>دانلود DXF کانتور و دنده‌ها</span>
            </button>
          </div>
        )}

        {/* تنظیمات اختصاصی سریع گولا / کافی‌بار / دوطبقه / یخچال / هود */}
        {uType === 'base_gola' && (
          <div className="studio-sidebar-section" style={sectionBox}>
            <div style={boxTitle}>پروفیل گولا (بدون دستگیره)</div>
            <select
              value={unit.golaProfile || 'L'}
              onChange={(e) => update({ golaProfile: e.target.value })}
              style={select}
            >
              <option value="L">پروفیل L تک‌شیار بالا</option>
              <option value="C">پروفیل L بالا + C میانی کشوها</option>
            </select>
          </div>
        )}

        {(uType === 'coffee_bar' || uType === 'wall_twotier' || uType === 'wall_curved_corner' || uType === 'wall_alu_glass') && (
          <div className="studio-sidebar-section" style={sectionBox}>
            <div style={boxTitle}>نورپردازی و جزئیات</div>
            <label style={checkLbl}>
              <input
                type="checkbox"
                checked={unit.hasUnderCabinetLed !== false && unit.hasLedLiner !== false}
                onChange={(e) => update({ hasUnderCabinetLed: e.target.checked, hasLedLiner: e.target.checked })}
              />
              <span>لاینر نوری مخفی LED</span>
            </label>
          </div>
        )}

        {uType === 'fridge_box' && (
          <div className="studio-sidebar-section" style={sectionBox}>
            <div style={boxTitle}>ابعاد دستگاه یخچال</div>
            <div style={grid2}>
              <label style={fieldCol}>
                <span style={lbl}>عرض یخچال</span>
                <NumericInput
                  min={0}
                  step={10}
                  value={unit.fridgeWidth ?? 910}
                  onChange={(val) => update({ fridgeWidth: val })}
                  style={numInput}
                />
              </label>
              <label style={fieldCol}>
                <span style={lbl}>ارتفاع یخچال</span>
                <NumericInput
                  min={0}
                  step={10}
                  value={unit.fridgeHeight ?? 1790}
                  onChange={(val) => update({ fridgeHeight: val })}
                  style={numInput}
                />
              </label>
            </div>
          </div>
        )}

        {/* آکاردئون بسته برای جزئیات برش، مراحل تولید و یراق (جلوگیری از شلوغی) */}
        <div className="studio-sidebar-section" style={sectionBox}>
          <button
            type="button"
            onClick={() => setShowWorkshopDetails((v) => !v)}
            style={accordionTrigger}
          >
            <span>
              تمام مراحل تولید و ریز برش ({unitProduction?.stages?.length || 0} ایستگاه • {unitAnalysis.parts.length} قطعه)
            </span>
            {showWorkshopDetails ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>

          {showWorkshopDetails && (
            <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {(unitProduction?.stages || []).map((st) => (
                <div
                  key={`${st.stationId}_${st.stepNumber}`}
                  style={{
                    padding: '6px 8px',
                    borderRadius: 6,
                    border: '1px solid var(--t-border)',
                    background: 'var(--t-bg-deep)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
                    <strong style={{ color: 'var(--t-text)' }}>
                      {st.stepNumber}. {st.label}
                    </strong>
                    <span style={stationChip}>{st.partCount}</span>
                  </div>
                  {(st.operations || []).slice(0, 3).map((op, idx) => (
                    <div key={`${st.stationId}_op_${idx}`} style={{ fontSize: 10, color: 'var(--t-text-mute)', marginTop: 2 }}>
                      • {op}
                    </div>
                  ))}
                </div>
              ))}
              {unitAnalysis.parts.slice(0, 12).map((p, i) => (
                <div key={`${p.name}_${i}`} style={miniPartRow}>
                  <span style={{ color: 'var(--t-text)', fontWeight: 600 }}>{p.name} (×{p.count || 1})</span>
                  <span dir="ltr" style={{ fontFamily: 'monospace', color: 'var(--t-text-mute)' }}>
                    {Math.round(p.length)}×{Math.round(p.width)}
                  </span>
                </div>
              ))}
              {!hideHardware && unitAnalysis.hardwareList?.length > 0 && (
                <div style={{ fontSize: 10.5, color: 'var(--t-text-mute)', borderTop: '1px solid var(--t-border)', paddingTop: 5 }}>
                  یراق: {unitAnalysis.hardwareList.map((h) => `${h.label} (${h.qty})`).join(' • ')}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* دکمه‌های ثبت نهایی یونیت و ذخیره به عنوان طرح */}
      <div style={{ ...footerBox, display: 'flex', flexDirection: 'column', gap: 5 }} className="studio-sidebar-footer">
        <button type="button" onClick={handleSave} className="studio-sidebar-primary-btn" style={primarySaveBtn}>
          {savedNotice ? <CheckCircle2 size={15} /> : <PackageCheck size={15} />}
          <span>{savedNotice ? 'در سفارش ثبت شد ✓' : 'ثبت / بروزرسانی در پروژه'}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            saveCurrentAsDesign({
              title: unit.title,
              categoryId: uType === 'coffee_bar' ? 'coffee_bar' : unit.category === 'wall' ? 'wall_hood' : unit.category === 'island' ? 'island_table' : unit.category === 'tall' ? 'tall_equipment' : 'base_kitchen',
              scope: 'unit',
              unitId: unit.id,
            });
            setSavedNotice(true);
            setTimeout(() => setSavedNotice(false), 1800);
          }}
          style={secondaryBtn}
        >
          <Sparkles size={13} color="#a78bfa" />
          <span>ذخیره این یونیت به عنوان طرح آماده</span>
        </button>
      </div>
    </aside>
  );
}

const sidebarWrap = {
  width: '100%',
  minWidth: 0,
  flex: 1,
  minHeight: 0,
  background: 'var(--t-bg-deep)',
  display: 'flex',
  flexDirection: 'column',
  overflow: 'hidden',
  userSelect: 'none',
};

const sidebarHeader = {
  padding: '12px 14px 8px',
  borderBottom: '1px solid var(--t-border)',
  background: 'var(--t-bg-panel)',
};

const catalogGrid = {
  flex: 1,
  overflowY: 'auto',
  padding: '10px 10px 84px',
  display: 'grid',
  gridTemplateColumns: '1fr 1fr',
  gap: 8,
  alignContent: 'start',
};

const productCard = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  padding: 6,
  borderRadius: 9,
  border: '1px solid var(--t-border)',
  background: 'var(--t-bg-panel)',
  cursor: 'pointer',
  textAlign: 'right',
  transition: 'border-color 0.15s ease',
};

const editTopNav = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  padding: '8px 10px',
  background: 'var(--t-bg-panel)',
  borderBottom: '1px solid var(--t-border)',
};

const prominentAddUnitBtn = {
  width: '100%',
  padding: '8px 10px',
  borderRadius: 7,
  border: 'none',
  background: '#10b981',
  color: '#fff',
  fontSize: 11.5,
  fontWeight: 800,
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 5,
  textAlign: 'center',
};

const doorEditSwitchBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '4px 8px',
  borderRadius: 8,
  border: '0.5px solid rgba(56, 189, 248, 0.45)',
  background: 'rgba(14, 165, 233, 0.14)',
  color: 'var(--t-accent-light, #38bdf8)',
  fontSize: 10.5,
  fontWeight: 800,
  cursor: 'pointer',
};

const livePopupBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '4px 8px',
  borderRadius: 8,
  border: 'none',
  background: 'var(--t-accent)',
  color: '#fff',
  fontSize: 10.5,
  fontWeight: 800,
  cursor: 'pointer',
};

const backBtn = {
  display: 'flex',
  alignItems: 'center',
  gap: 5,
  padding: '4px 9px',
  borderRadius: 6,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-deep)',
  color: 'var(--t-accent)',
  fontSize: 11,
  fontWeight: 700,
  cursor: 'pointer',
};

const miniIconBtn = {
  width: 26,
  height: 26,
  borderRadius: 6,
  border: '1px solid var(--t-border)',
  background: 'var(--t-bg-deep)',
  color: 'var(--t-text-mute)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
};

const selectedHero = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  padding: 10,
  background: 'var(--t-bg-panel)',
  borderBottom: '1px solid var(--t-border)',
};

const scrollArea = {
  flex: 1,
  overflowY: 'auto',
  padding: '10px 10px 84px',
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
};

const sectionBox = {
  background: 'var(--t-bg-panel)',
  border: '0.5px solid var(--t-border)',
  borderRadius: 14,
  padding: 10,
};

const boxTitle = {
  fontSize: 11,
  fontWeight: 800,
  color: 'var(--t-text-soft2)',
  marginBottom: 6,
};

const grid2 = {
  display: 'grid',
  gridTemplateColumns: '1fr 1fr',
  gap: 6,
};

const grid3 = {
  display: 'grid',
  gridTemplateColumns: 'repeat(3, 1fr)',
  gap: 6,
};

const fieldCol = {
  display: 'flex',
  flexDirection: 'column',
  gap: 2,
};

const lbl = {
  fontSize: 10,
  color: 'var(--t-text-faint)',
};

const numInput = {
  width: '100%',
  padding: '5px 6px',
  borderRadius: 6,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-deep)',
  color: 'var(--t-text)',
  fontSize: 11.5,
  fontFamily: 'monospace',
  outline: 'none',
};

const select = {
  width: '100%',
  padding: '5px 6px',
  borderRadius: 6,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-deep)',
  color: 'var(--t-text)',
  fontSize: 11,
  outline: 'none',
};

const checkLbl = {
  display: 'flex',
  alignItems: 'center',
  gap: 5,
  fontSize: 11,
  color: 'var(--t-text-soft)',
  cursor: 'pointer',
};

const dxfMiniBtn = {
  marginTop: 8,
  width: '100%',
  padding: '6px 8px',
  borderRadius: 6,
  border: '1px solid #7c3aed',
  background: 'rgba(124,58,237,0.1)',
  color: '#7c3aed',
  fontSize: 11,
  fontWeight: 700,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 5,
  cursor: 'pointer',
};

const accordionTrigger = {
  width: '100%',
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  background: 'transparent',
  border: 'none',
  color: 'var(--t-text-soft2)',
  fontSize: 11,
  fontWeight: 700,
  cursor: 'pointer',
  padding: 0,
};

const stationChip = {
  fontSize: 10,
  padding: '2px 7px',
  borderRadius: 999,
  background: 'var(--t-bg-deep)',
  border: '1px solid var(--t-border)',
  color: 'var(--t-accent)',
  fontWeight: 700,
};

const miniPartRow = {
  display: 'flex',
  justifyContent: 'space-between',
  fontSize: 10.5,
  padding: '2px 0',
  borderBottom: '1px solid var(--t-border-soft)',
};

const footerBox = {
  padding: 10,
  borderTop: '1px solid var(--t-border)',
  background: 'var(--t-bg-panel)',
};

const primarySaveBtn = {
  width: '100%',
  padding: '8px 12px',
  borderRadius: 7,
  border: 'none',
  background: 'var(--t-accent)',
  color: '#fff',
  fontSize: 12,
  fontWeight: 800,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  cursor: 'pointer',
};

const secondaryBtn = {
  width: '100%',
  padding: '7px 10px',
  borderRadius: 7,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-deep)',
  color: 'var(--t-text-soft)',
  fontSize: 11,
  fontWeight: 700,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  cursor: 'pointer',
};

const moveStepBtn = {
  padding: '6px 8px',
  borderRadius: 6,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-deep)',
  color: 'var(--t-text)',
  fontSize: 11,
  fontWeight: 700,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 4,
  cursor: 'pointer',
};

const gapMiniBtn = {
  padding: '2px 7px',
  borderRadius: 5,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-deep)',
  color: 'var(--t-accent)',
  fontSize: 10.5,
  fontWeight: 700,
  cursor: 'pointer',
};

export default SimpleKitchenSidebar;
