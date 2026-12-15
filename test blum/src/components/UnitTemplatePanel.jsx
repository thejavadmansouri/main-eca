import React, { useMemo, useState } from 'react';
import {
  X,
  Boxes,
  Plus,
  Trash2,
  Ruler,
  CheckCircle2,
  Search,
  Scissors,
  Workflow,
  Wrench,
} from 'lucide-react';
import { useDoorStore } from '../store/useDoorStore';
import { buildUnitFromTemplate, listTemplates } from '../utils/unitTemplateEngine';
import { UNIT_CATEGORY_META } from '../utils/unitPresets';
import { DOOR_PATTERNS } from '../utils/doorPatterns';
import { UnitPhotoThumb } from './UnitPhotoThumb';
import { NumericInput } from './NumericInput';

/**
 * پنل جامع ساخت و سفارشی‌سازی یونیت از کتابخانه قالب‌های کارگاه
 * پوشش کامل: کافی‌بار، باکس یخچال، هود، جزیره، فر، سوپرمارکت، آبچکان، کنج، زیرسینک و...
 * با پیش‌نمایش زنده: قطعات برش | روند و مراحل تولید | یراق بلوم و ملزومات کارگاه
 */
export function UnitTemplatePanel({ onClose }) {
  const {
    catalogs,
    orderList,
    editingOrderItemId,
    addUnitFromTemplate,
    setEditingOrderItemId,
  } = useDoorStore();

  const templates = useMemo(() => listTemplates(catalogs), [catalogs]);
  const editingItem = useMemo(
    () => (editingOrderItemId ? orderList.find((x) => x.id === editingOrderItemId) : null),
    [editingOrderItemId, orderList]
  );

  const initialTplId = editingItem?.templateId || templates[0]?.id || null;
  const initialCfg = editingItem?.recipeConfig || {};

  const [categoryFilter, setCategoryFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeId, setActiveId] = useState(initialTplId);
  const [extraCfg, setExtraCfg] = useState(() => ({ ...initialCfg }));
  const [qty, setQty] = useState(() => editingItem?.quantity || 1);
  const [previewTab, setPreviewTab] = useState('parts'); // 'parts' | 'workflow' | 'hardware'
  const [cart, setCart] = useState([]);
  const [flash, setFlash] = useState('');

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return templates.filter((t) => {
      if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
      if (q && !`${t.label} ${t.unitType || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [templates, categoryFilter, searchQuery]);

  const activeMeta = templates.find((t) => t.id === activeId) || templates[0];

  const cfg = useMemo(
    () => ({
      width: extraCfg.width ?? activeMeta?.defaultW ?? 800,
      height: extraCfg.height ?? activeMeta?.defaultH ?? 850,
      depth: extraCfg.depth ?? activeMeta?.defaultD ?? 560,
      doorStyle: extraCfg.doorStyle ?? 'flat',
      doorMaterialId: extraCfg.doorMaterialId ?? 'oak_18',
      carcassMaterialId:
        extraCfg.carcassMaterialId ??
        (activeMeta?.unitType === 'base_sink' || activeMeta?.unitType === 'bathroom_vanity' ? 'pvc_16' : 'white_16'),
      overlayMode: extraCfg.overlayMode ?? 'full_overlay',
      finishId: extraCfg.finishId ?? null,
      requiresVeneerPress: extraCfg.finishId === 'finish_veneer_press',
      drawerCount: extraCfg.drawerCount ?? 3,
      shelvesCount: extraCfg.shelvesCount ?? 1,
      lowerHeight: extraCfg.lowerHeight ?? 850,
      nicheHeight: extraCfg.nicheHeight ?? 550,
      lowerFrontType: extraCfg.lowerFrontType ?? 'drawers',
      upperFrontType: extraCfg.upperFrontType ?? 'door_double',
      hasLedLiner: extraCfg.hasLedLiner ?? true,
      hasCupShelf: extraCfg.hasCupShelf ?? true,
      fridgeWidth: extraCfg.fridgeWidth ?? (activeMeta?.id === 'ut_fridge_single' ? 700 : 910),
      fridgeHeight: extraCfg.fridgeHeight ?? 1790,
      sideClearance: extraCfg.sideClearance ?? 25,
      topClearance: extraCfg.topClearance ?? 50,
      ductDiameter: extraCfg.ductDiameter ?? 150,
      hasDuctCutout: extraCfg.hasDuctCutout ?? true,
      doorOverhang: extraCfg.doorOverhang ?? 30,
      overhangDepth: extraCfg.overhangDepth ?? 300,
      hasWaterfallSides: extraCfg.hasWaterfallSides ?? activeMeta?.id === 'ut_island_waterfall',
      backPanelStyle: extraCfg.backPanelStyle ?? 'fluted_panel',
      quantity: qty,
    }),
    [extraCfg, activeMeta, qty]
  );

  const preview = useMemo(() => {
    if (!activeId) return null;
    try {
      return buildUnitFromTemplate(activeId, cfg, catalogs);
    } catch {
      return null;
    }
  }, [activeId, cfg, catalogs]);

  const selectTemplate = (t) => {
    setActiveId(t.id);
    setExtraCfg({
      width: t.defaultW,
      height: t.defaultH,
      depth: t.defaultD,
      carcassMaterialId: t.unitType === 'base_sink' || t.unitType === 'bathroom_vanity' ? 'pvc_16' : 'white_16',
      hasWaterfallSides: t.id === 'ut_island_waterfall',
    });
  };

  const patchCfg = (patch) => setExtraCfg((prev) => ({ ...prev, ...patch }));

  const addToCart = () => {
    if (!preview) return;
    setCart((c) => [
      ...c,
      {
        key: `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        templateId: activeId,
        label: preview.label,
        cfg: { ...cfg },
        pieceCount: preview.totals.pieceCount,
        areaM2: preview.totals.areaM2,
        quantity: qty,
      },
    ]);
    setQty(1);
  };

  const commitCart = () => {
    if (editingItem && preview) {
      addUnitFromTemplate(activeId, { ...cfg, quantity: qty }, editingItem.id);
      setEditingOrderItemId(null);
      setFlash('تغییرات یونیت در لیست سفارش اعمال و همه‌چیز بازمحاسبه شد ✓');
      setTimeout(() => onClose?.(), 900);
      return;
    }

    const list = cart.length
      ? cart
      : preview
      ? [{ templateId: activeId, cfg: { ...cfg }, quantity: qty }]
      : [];
    if (!list.length) return;
    let totalUnits = 0;
    list.forEach((item) => {
      addUnitFromTemplate(item.templateId, { ...item.cfg, quantity: item.quantity });
      totalUnits += item.quantity || 1;
    });
    setCart([]);
    setQty(1);
    setFlash(`${totalUnits} یونیت به سفارش و نقشه تولید اضافه شد ✓`);
    setTimeout(() => setFlash(''), 2500);
  };

  const cartTotals = cart.reduce(
    (acc, c) => ({
      units: acc.units + c.quantity,
      pieces: acc.pieces + c.pieceCount * c.quantity,
      area: acc.area + c.areaM2 * c.quantity,
    }),
    { units: 0, pieces: 0, area: 0 }
  );

  const activeUnitType = activeMeta?.unitType || 'base_standard';

  return (
    <div style={overlay} onClick={onClose}>
      <div style={modal} onClick={(e) => e.stopPropagation()}>
        {/* هدر */}
        <div style={header}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={badge}><Boxes size={18} /></div>
            <div>
              <h3 style={{ margin: 0, fontSize: 16 }}>
                {editingItem ? `ویرایش جزئیات یونیت: ${editingItem.title}` : 'کتابخانه کامل یونیت‌های آشپزخانه و نجاری'}
              </h3>
              <span style={{ fontSize: 11, color: 'var(--t-text-faint)' }}>
                انتخاب نمونه (کافی‌بار، یخچال، هود، جزیره، فر، آبچکان...) ➔ تغییر جزئیات ➔ تولید خودکار قطعات، یراق بلوم و مراحل کارگاه
              </span>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {flash && <span style={{ color: 'var(--t-success-light)', fontSize: 12, fontWeight: 700 }}>{flash}</span>}
            <button onClick={onClose} style={iconBtn}><X size={16} /></button>
          </div>
        </div>

        <div style={body}>
          {/* ستون قالب‌ها با جستجو و دسته‌بندی */}
          <div style={tplCol}>
            <div style={searchBox}>
              <Search size={13} color="var(--t-text-faint)" />
              <input
                type="text"
                placeholder="جستجوی یونیت..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={searchInput}
              />
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 10 }}>
              {UNIT_CATEGORY_META.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  style={{
                    ...catChip,
                    background: categoryFilter === cat.id ? 'var(--t-accent)' : 'var(--t-bg-app)',
                    color: categoryFilter === cat.id ? '#fff' : 'var(--t-text-mute)',
                  }}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div style={{ maxHeight: 440, overflowY: 'auto' }}>
              {filteredTemplates.map((t) => (
                <button
                  key={t.id}
                  onClick={() => selectTemplate(t)}
                  style={{
                    ...tplBtn,
                    borderColor: activeId === t.id ? 'var(--t-accent-light)' : 'var(--t-border)',
                    background: activeId === t.id ? 'var(--t-bg-row2)' : 'var(--t-bg-panel)',
                  }}
                >
                  <UnitPhotoThumb unitType={t.unitType} templateId={t.id} width={66} height={50} radius={6} alt={t.label} />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, textAlign: 'right' }}>
                    <span style={{ fontSize: 11.5, fontWeight: activeId === t.id ? 700 : 500, lineHeight: 1.35 }}>
                      {t.label}
                    </span>
                    <span style={{ fontSize: 10, color: 'var(--t-text-faint)' }} dir="ltr">
                      {t.defaultW}×{t.defaultH}×{t.defaultD} mm
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* ستون تنظیمات و پیش‌نمایش چندتب */}
          <div style={cfgCol}>
            {/* کارت عکس محصول و مشخصات کلی */}
            {activeMeta && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 10, borderRadius: 10, background: 'var(--t-bg-panel)', border: '1px solid var(--t-border)', marginBottom: 6 }}>
                <UnitPhotoThumb
                  unitType={activeMeta.unitType}
                  templateId={activeMeta.id}
                  width={128}
                  height={96}
                  radius={8}
                  alt={activeMeta.label}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--t-text)', marginBottom: 4 }}>
                    {activeMeta.label}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--t-text-mute)', lineHeight: 1.6 }}>
                    ابعاد فعلی: <strong dir="ltr">{cfg.width} × {cfg.height} × {cfg.depth} mm</strong>
                  </div>
                  {preview && (
                    <div style={{ fontSize: 11, color: 'var(--t-accent-light)', marginTop: 2 }}>
                      {preview.totals.pieceCount} قطعه برش • {preview.totals.areaM2} m² • {preview.hardwareList.length} نوع یراق
                    </div>
                  )}
                </div>
              </div>
            )}

            <div style={sectionLabel}>ابعاد و ساختار یونیت (mm)</div>
            <div style={dimsRow}>
              {[
                { key: 'width', label: 'عرض W', max: 10000 },
                { key: 'height', label: 'ارتفاع H', max: 5000 },
                { key: 'depth', label: 'عمق D', max: 3000 },
              ].map((f) => (
                <label key={f.key} style={fieldWrap}>
                  <span style={fieldLabel}>{f.label}</span>
                  <NumericInput
                    min={50}
                    max={f.max}
                    step={5}
                    value={cfg[f.key]}
                    onChange={(val) => patchCfg({ [f.key]: val })}
                    style={numInput}
                  />
                </label>
              ))}
              <label style={fieldWrap}>
                <span style={fieldLabel}>تعداد</span>
                <NumericInput
                  min={1}
                  max={500}
                  value={qty}
                  onChange={(val) => setQty(val)}
                  style={numInput}
                />
              </label>
            </div>

            {/* کنترل‌های تخصصی پویا بر اساس نوع یونیت */}
            {activeUnitType === 'coffee_bar' && (
              <div style={specialBox}>
                <div style={specialTitle}>تنظیمات تخصصی کافی‌بار (۳ زون)</div>
                <div style={dimsRow}>
                  <label style={fieldWrap}>
                    <span style={fieldLabel}>ارتفاع پایین</span>
                    <NumericInput min={100} max={2500} step={10} value={cfg.lowerHeight} onChange={(val) => patchCfg({ lowerHeight: val })} style={numInput} />
                  </label>
                  <label style={fieldWrap}>
                    <span style={fieldLabel}>ارتفاع نیش وسط</span>
                    <NumericInput min={100} max={2000} step={10} value={cfg.nicheHeight} onChange={(val) => patchCfg({ nicheHeight: val })} style={numInput} />
                  </label>
                  <label style={fieldWrap}>
                    <span style={fieldLabel}>پایین</span>
                    <select value={cfg.lowerFrontType} onChange={(e) => patchCfg({ lowerFrontType: e.target.value })} style={select}>
                      <option value="drawers">کشویی</option>
                      <option value="door_double">دو درب</option>
                    </select>
                  </label>
                  <label style={fieldWrap}>
                    <span style={fieldLabel}>بالا</span>
                    <select value={cfg.upperFrontType} onChange={(e) => patchCfg({ upperFrontType: e.target.value })} style={select}>
                      <option value="door_double">دو درب</option>
                      <option value="glass">ویترین شیشه</option>
                    </select>
                  </label>
                </div>
                <div style={{ display: 'flex', gap: 14, fontSize: 11 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                    <input type="checkbox" checked={cfg.hasLedLiner} onChange={(e) => patchCfg({ hasLedLiner: e.target.checked })} />
                    <span>شیار لاینر نوری LED</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                    <input type="checkbox" checked={cfg.hasCupShelf} onChange={(e) => patchCfg({ hasCupShelf: e.target.checked })} />
                    <span>شلف ماگ و لیوان</span>
                  </label>
                </div>
              </div>
            )}

            {activeUnitType === 'fridge_box' && (
              <div style={specialBox}>
                <div style={specialTitle}>مشخصات دستگاه یخچال و تلرانس تهویه</div>
                <div style={dimsRow}>
                  <label style={fieldWrap}>
                    <span style={fieldLabel}>عرض یخچال</span>
                    <NumericInput
                      min={300}
                      max={2500}
                      step={5}
                      value={cfg.fridgeWidth}
                      onChange={(fw) => {
                        patchCfg({ fridgeWidth: fw, width: fw + cfg.sideClearance * 2 + 36 });
                      }}
                      style={numInput}
                    />
                  </label>
                  <label style={fieldWrap}>
                    <span style={fieldLabel}>ارتفاع یخچال</span>
                    <NumericInput min={500} max={2800} step={5} value={cfg.fridgeHeight} onChange={(val) => patchCfg({ fridgeHeight: val })} style={numInput} />
                  </label>
                  <label style={fieldWrap}>
                    <span style={fieldLabel}>فاصله بغل</span>
                    <NumericInput
                      min={0}
                      max={500}
                      step={5}
                      value={cfg.sideClearance}
                      onChange={(sc) => {
                        patchCfg({ sideClearance: sc, width: cfg.fridgeWidth + sc * 2 + 36 });
                      }}
                      style={numInput}
                    />
                  </label>
                  <label style={fieldWrap}>
                    <span style={fieldLabel}>تهویه سقف</span>
                    <NumericInput min={0} max={500} step={5} value={cfg.topClearance} onChange={(val) => patchCfg({ topClearance: val })} style={numInput} />
                  </label>
                </div>
              </div>
            )}

            {activeUnitType === 'hood_unit' && (
              <div style={specialBox}>
                <div style={specialTitle}>تنظیمات کانال دودکش و درب هود</div>
                <div style={dimsRow}>
                  <label style={fieldWrap}>
                    <span style={fieldLabel}>قطر دودکش</span>
                    <select value={cfg.ductDiameter} onChange={(e) => patchCfg({ ductDiameter: +e.target.value })} style={select}>
                      <option value={120}>۱۲۰ mm</option>
                      <option value={150}>۱۵۰ mm</option>
                    </select>
                  </label>
                  <label style={fieldWrap}>
                    <span style={fieldLabel}>پوشش پایین درب</span>
                    <NumericInput min={0} max={300} step={5} value={cfg.doorOverhang} onChange={(val) => patchCfg({ doorOverhang: val })} style={numInput} />
                  </label>
                </div>
              </div>
            )}

            {activeUnitType === 'island' && (
              <div style={specialBox}>
                <div style={specialTitle}>تنظیمات پیشخوان و آبشار جزیره</div>
                <div style={dimsRow}>
                  <label style={fieldWrap}>
                    <span style={fieldLabel}>پیشخوان صندلی</span>
                    <NumericInput min={0} max={1000} step={25} value={cfg.overhangDepth} onChange={(val) => patchCfg({ overhangDepth: val })} style={numInput} />
                  </label>
                  <label style={fieldWrap}>
                    <span style={fieldLabel}>پشت جزیره</span>
                    <select value={cfg.backPanelStyle} onChange={(e) => patchCfg({ backPanelStyle: e.target.value })} style={select}>
                      <option value="fluted_panel">پنل شیاردار CNC</option>
                      <option value="plain_panel">پنل ساده</option>
                    </select>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11 }}>
                    <input type="checkbox" checked={Boolean(cfg.hasWaterfallSides)} onChange={(e) => patchCfg({ hasWaterfallSides: e.target.checked })} />
                    <span>پنل آبشاری بغل (۴۵°)</span>
                  </label>
                </div>
              </div>
            )}

            {/* طرح درب، متریال و پرداخت */}
            <div style={dimsRow}>
              <label style={fieldWrap}>
                <span style={fieldLabel}>طرح درب</span>
                <select value={cfg.doorStyle} onChange={(e) => patchCfg({ doorStyle: e.target.value })} style={select}>
                  <option value="flat">مدرن ساده</option>
                  <option value="shaker">شیکر / کلاف</option>
                  <option value="double_frame">قاب دوبل CNC</option>
                  <option value="glass">ویترینی شیشه</option>
                  <option value="fluted">شیاردار / فلوت</option>
                  {Object.values(DOOR_PATTERNS).map((p) => (
                    <option key={p.id} value={p.id}>{p.label}</option>
                  ))}
                </select>
              </label>
              <label style={fieldWrap}>
                <span style={fieldLabel}>متریال درب</span>
                <select value={cfg.doorMaterialId} onChange={(e) => patchCfg({ doorMaterialId: e.target.value })} style={select}>
                  {catalogs.materials.map((m) => (
                    <option key={m.id} value={m.id}>{m.label}</option>
                  ))}
                </select>
              </label>
              <label style={fieldWrap}>
                <span style={fieldLabel}>متریال بدنه</span>
                <select value={cfg.carcassMaterialId} onChange={(e) => patchCfg({ carcassMaterialId: e.target.value })} style={select}>
                  {catalogs.materials.map((m) => (
                    <option key={m.id} value={m.id}>{m.label}</option>
                  ))}
                </select>
              </label>
              <label style={fieldWrap}>
                <span style={fieldLabel}>اورلی درب (Polyboard)</span>
                <select value={cfg.overlayMode || 'full_overlay'} onChange={(e) => patchCfg({ overlayMode: e.target.value })} style={select}>
                  <option value="full_overlay">روبند کامل</option>
                  <option value="half_overlay">نیم‌روبند</option>
                  <option value="inset">توکار</option>
                </select>
              </label>
              <label style={fieldWrap}>
                <span style={fieldLabel}>پرداخت (مسیر رنگ/وکیوم/پرس روکش)</span>
                <select value={cfg.finishId || ''} onChange={(e) => patchCfg({ finishId: e.target.value || null })} style={select}>
                  <option value="">خودکار</option>
                  {catalogs.finishes.map((f) => (
                    <option key={f.id} value={f.id}>{f.label}</option>
                  ))}
                </select>
              </label>
            </div>

            {/* پیش‌نمایش چندتب: قطعات / مراحل تولید / یراق و ملزومات */}
            {preview && (
              <div style={previewBox}>
                <div style={previewHead}>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {[
                      { id: 'parts', label: `قطعات (${preview.totals.pieceCount})`, icon: Scissors },
                      { id: 'workflow', label: 'مراحل و روند تولید', icon: Workflow },
                      { id: 'hardware', label: 'یراق بلوم و ملزومات', icon: Wrench },
                    ].map((tb) => {
                      const Icon = tb.icon;
                      return (
                        <button
                          key={tb.id}
                          type="button"
                          onClick={() => setPreviewTab(tb.id)}
                          style={{
                            ...miniTab,
                            background: previewTab === tb.id ? 'var(--t-accent)' : 'var(--t-bg-app)',
                            color: previewTab === tb.id ? '#fff' : 'var(--t-text-mute)',
                          }}
                        >
                          <Icon size={12} /> {tb.label}
                        </button>
                      );
                    })}
                  </div>
                  <span style={{ fontSize: 11, color: 'var(--t-text-mute)' }}>
                    {preview.totals.areaM2} m² | نوار: {preview.totals.pvcMeters}m
                  </span>
                </div>

                {previewTab === 'parts' && (
                  <table style={table}>
                    <thead>
                      <tr>
                        <th style={th}>قطعه</th>
                        <th style={th}>تعداد</th>
                        <th style={th}>طول×عرض</th>
                        <th style={th}>متریال</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.parts.map((p, i) => (
                        <tr key={i}>
                          <td style={td}>{p.name}</td>
                          <td style={td}>{p.count || 1}</td>
                          <td style={td} dir="ltr">{Math.round(p.length)}×{Math.round(p.width)}</td>
                          <td style={{ ...td, color: 'var(--t-text-faint)' }}>{p.material}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {previewTab === 'workflow' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 4 }}>
                      {preview.productionSummary.map((st) => (
                        <span key={st.id} style={hwChip}>
                          {st.code}: {st.partsCount} قطعه
                        </span>
                      ))}
                    </div>
                    <table style={table}>
                      <thead>
                        <tr>
                          <th style={th}>قطعه</th>
                          <th style={th}>مسیر ایستگاه‌های کارگاه</th>
                        </tr>
                      </thead>
                      <tbody>
                        {preview.parts.map((p, i) => (
                          <tr key={i}>
                            <td style={td}>{p.name}</td>
                            <td style={{ ...td, color: 'var(--t-success-light)' }}>
                              {(p.productionRoute || []).filter((s) => s.active).map((s) => s.stationBadge).join(' ➔ ')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {previewTab === 'hardware' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={hwRow}>
                      <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--t-accent-light)' }}>یراق بلوم و اصلی:</span>
                      {preview.hardwareList.map((h) => (
                        <span key={h.id} style={hwChip}>
                          {h.label} ×{h.qty} {h.unit}
                        </span>
                      ))}
                    </div>
                    <div style={hwRow}>
                      <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--t-warning-light)' }}>لوازم جانبی و مصرفی کارگاه:</span>
                      {preview.accessoriesList.map((a, i) => (
                        <span key={i} style={hwChip}>
                          {a.name}: {a.qty} {a.unit}
                        </span>
                      ))}
                    </div>
                    {preview.notes.length > 0 && (
                      <ul style={notesList}>
                        {preview.notes.map((n, i) => <li key={i}>{n}</li>)}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              {!editingItem && (
                <button onClick={addToCart} style={primaryBtn}>
                  <Plus size={14} /> افزودن به سبد
                </button>
              )}
              <button onClick={commitCart} style={commitBtn}>
                <CheckCircle2 size={14} />
                {editingItem
                  ? 'بروزرسانی این یونیت در سفارش و بازمحاسبه'
                  : `ثبت در پروژه ${cart.length ? `(${cart.length})` : ''}`}
              </button>
            </div>
          </div>
        </div>

        {/* سبد */}
        {cart.length > 0 && (
          <div style={cartBox}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--t-text-soft)' }}>
                سبد پروژه — {cartTotals.units} یونیت، {cartTotals.pieces} قطعه، {cartTotals.area.toFixed(2)} m²
              </span>
              <button onClick={() => setCart([])} style={ghostBtn}>خالی کردن</button>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {cart.map((c) => (
                <span key={c.key} style={cartChip}>
                  <Ruler size={11} />
                  {c.label} {c.cfg.width}×{c.cfg.height} ×{c.quantity}
                  <button
                    onClick={() => setCart((list) => list.filter((x) => x.key !== c.key))}
                    style={cartDel}
                  >
                    <Trash2 size={11} />
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const overlay = {
  position: 'fixed', inset: 0, background: 'rgba(2,6,23,0.78)', zIndex: 1000,
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  direction: 'rtl', fontFamily: 'inherit',
};
const modal = {
  width: 'min(1160px, 96vw)', maxHeight: '92vh', background: 'var(--t-bg-modal)',
  border: '1px solid var(--t-border)', borderRadius: 14, display: 'flex',
  flexDirection: 'column', overflowY: 'auto',
  boxShadow: '0 20px 60px rgba(0,0,0,0.55)', paddingBottom: 14,
};
const header = {
  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
  padding: '14px 18px', borderBottom: '1px solid var(--t-border)',
  position: 'sticky', top: 0, background: 'var(--t-bg-modal)', zIndex: 5,
};
const badge = {
  width: 34, height: 34, borderRadius: 8, background: 'var(--t-accent)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff',
};
const body = { display: 'grid', gridTemplateColumns: '290px 1fr', gap: 14, padding: 16 };
const tplCol = {
  background: 'var(--t-bg-panel)', border: '1px solid var(--t-border)',
  borderRadius: 10, padding: 12, alignSelf: 'start',
};
const searchBox = {
  display: 'flex', alignItems: 'center', gap: 6, background: 'var(--t-bg-app)',
  border: '1px solid var(--t-border-strong)', borderRadius: 7, padding: '5px 8px', marginBottom: 8,
};
const searchInput = {
  background: 'transparent', border: 'none', color: 'var(--t-text)',
  fontSize: 12, outline: 'none', width: '100%',
};
const catChip = {
  border: '1px solid var(--t-border)', borderRadius: 999, padding: '3px 8px',
  fontSize: 10.5, fontWeight: 600, cursor: 'pointer',
};
const cfgCol = { display: 'flex', flexDirection: 'column', gap: 6 };
const sectionLabel = { fontSize: 11, fontWeight: 700, color: 'var(--t-text-faint)', marginBottom: 4 };
const tplBtn = {
  width: '100%', display: 'flex', flexDirection: 'row', alignItems: 'center',
  gap: 8, background: 'var(--t-bg-panel)', border: '1px solid var(--t-border)',
  borderRadius: 8, padding: '6px 8px', cursor: 'pointer', marginBottom: 6,
  color: 'var(--t-text-soft)', textAlign: 'right',
};
const specialBox = {
  background: 'var(--t-bg-panel)', border: '1px solid var(--t-accent)',
  borderRadius: 10, padding: 10, marginBottom: 4,
};
const specialTitle = { fontSize: 11.5, fontWeight: 800, color: 'var(--t-accent-light)', marginBottom: 6 };
const dimsRow = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(115px, 1fr))', gap: 8, marginBottom: 6 };
const fieldWrap = { display: 'flex', flexDirection: 'column', gap: 3, marginBottom: 4 };
const fieldLabel = { fontSize: 10.5, color: 'var(--t-text-faint)' };
const numInput = {
  background: 'var(--t-bg-app)', border: '1px solid var(--t-border-strong)',
  borderRadius: 6, color: 'var(--t-accent-light)', padding: '6px 8px',
  fontSize: 12, outline: 'none', fontFamily: 'monospace',
};
const select = {
  background: 'var(--t-bg-app)', border: '1px solid var(--t-border-strong)',
  borderRadius: 6, color: 'var(--t-text-soft)', padding: '6px 8px', fontSize: 11.5, outline: 'none',
};
const previewBox = {
  marginTop: 4, background: 'var(--t-bg-panel)', border: '1px solid var(--t-border)',
  borderRadius: 10, padding: 10, maxHeight: 270, overflowY: 'auto',
};
const previewHead = {
  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
  marginBottom: 8, color: 'var(--t-text-soft)', flexWrap: 'wrap', gap: 6,
};
const miniTab = {
  display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 9px',
  borderRadius: 6, border: '1px solid var(--t-border)', fontSize: 11, fontWeight: 700, cursor: 'pointer',
};
const table = { width: '100%', borderCollapse: 'collapse', fontSize: 11 };
const th = {
  textAlign: 'right', color: 'var(--t-text-faint)', fontWeight: 600,
  padding: '4px 6px', borderBottom: '1px solid var(--t-border)',
};
const td = {
  color: 'var(--t-text-soft2)', padding: '4px 6px',
  borderBottom: '1px solid var(--t-border-soft)',
};
const hwRow = { display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' };
const hwChip = {
  fontSize: 10.5, background: 'var(--t-bg-row2)', color: 'var(--t-text-soft2)',
  borderRadius: 999, padding: '3px 9px', border: '1px solid var(--t-border)',
};
const notesList = {
  margin: '4px 0 0', paddingRight: 16, fontSize: 10.5,
  color: 'var(--t-warning-light)', lineHeight: 1.7,
};
const primaryBtn = {
  display: 'inline-flex', alignItems: 'center', gap: 6, background: 'var(--t-bg-row2)',
  color: 'var(--t-text-soft)', border: '1px solid var(--t-border-strong)',
  borderRadius: 7, padding: '8px 14px', fontSize: 12, fontWeight: 600, cursor: 'pointer',
};
const commitBtn = {
  display: 'inline-flex', alignItems: 'center', gap: 6, background: 'var(--t-accent)',
  color: '#fff', border: 'none', borderRadius: 7, padding: '8px 16px',
  fontSize: 12, fontWeight: 700, cursor: 'pointer',
};
const ghostBtn = {
  background: 'transparent', color: 'var(--t-text-faint)', border: '1px solid var(--t-border)',
  borderRadius: 6, padding: '3px 10px', fontSize: 11, cursor: 'pointer',
};
const cartBox = {
  margin: '0 16px', background: 'var(--t-bg-panel)',
  border: '1px solid var(--t-border)', borderRadius: 10, padding: 12,
};
const cartChip = {
  display: 'inline-flex', alignItems: 'center', gap: 5,
  background: 'var(--t-bg-row2)', color: 'var(--t-text-soft2)',
  borderRadius: 8, padding: '4px 9px', fontSize: 10.5,
};
const cartDel = {
  background: 'transparent', border: 'none', color: 'var(--t-danger)',
  cursor: 'pointer', display: 'inline-flex', padding: 0,
};
const iconBtn = {
  background: 'var(--t-bg-panel)', border: '1px solid var(--t-border-strong)',
  color: 'var(--t-text-soft2)', width: 30, height: 30, borderRadius: 6,
  cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
};

export default UnitTemplatePanel;
