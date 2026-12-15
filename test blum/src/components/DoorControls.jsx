import React from 'react';
import {
  useDoorStore,
  STYLE_MULTIPLIERS,
  MATERIAL_MULTIPLIERS,
  isEmbeddedKardoWizardMode,
} from '../store/useDoorStore';
import { downloadDoorDXF } from '../utils/exportDxf';
import { DOOR_PATTERNS, getPatternList, PATTERN_CATEGORIES, defaultPatternParams } from '../utils/doorPatterns';
import { getPlusChoobDoorByCode } from '../utils/plusChoobCatalog';
import { selectBlumHingeCranking } from '../utils/blumHardwareEngine';
import { CustomPatternPanel } from './CustomPatternPanel';
import { PlusChoobDoorPicker } from './PlusChoobDoorPicker';
import { RalColorSection } from './RalColorSection';
import { NumericInput } from './NumericInput';
import {
  Sliders,
  Download,
  DoorOpen,
  PlusCircle,
  Layers,
} from 'lucide-react';

export function DoorControls() {
  const s = useDoorStore();
  const isEmbedded = isEmbeddedKardoWizardMode();
  const hideHardware = s.hardwareScope === 'NONE';
  const selectedWallUnit = (s.wallUnits || []).find((u) => u.id === s.selectedWallUnitId) || null;
  const isTargetedKitchenDoor = Boolean(
    selectedWallUnit && (s.activeUnitEditScope === 'door' || s.activeTab === 'designer'),
  );
  const [appliedNotice, setAppliedNotice] = React.useState(false);
  const lastSyncedUnitIdRef = React.useRef(null);
  const selectedPlusDoor = s.doorModelCode ? getPlusChoobDoorByCode(s.doorModelCode) : null;

  const mapMaterialTypeToDoorMatId = (matType, fallbackId) => {
    if (matType === 'oak') return 'oak_18';
    if (matType === 'walnut') return 'walnut_18';
    if (matType === 'beech') return 'beech_18';
    return fallbackId || 'white_16';
  };

  const pushDoorPatchToSelectedUnit = React.useCallback(
    (patch) => {
      if (!selectedWallUnit) return;
      const fn = s.updateWallUnitDoor || s.updateWallUnit;
      fn?.(selectedWallUnit.id, patch);
    },
    [selectedWallUnit, s.updateWallUnitDoor, s.updateWallUnit],
  );

  // همگام‌سازی اولیه تنظیمات درب از یونیت انتخاب‌شده در چیدمان آشپزخانه
  React.useEffect(() => {
    if (!isTargetedKitchenDoor || !selectedWallUnit) {
      lastSyncedUnitIdRef.current = null;
      return;
    }
    if (lastSyncedUnitIdRef.current === selectedWallUnit.id) return;
    lastSyncedUnitIdRef.current = selectedWallUnit.id;
    const syncPatch = {};
    if (selectedWallUnit.doorStyle) syncPatch.style = selectedWallUnit.doorStyle;
    if (selectedWallUnit.doorModelCode !== undefined) syncPatch.doorModelCode = selectedWallUnit.doorModelCode || '';
    if (selectedWallUnit.color) syncPatch.color = selectedWallUnit.color;
    if (selectedWallUnit.ralCode !== undefined) syncPatch.ralCode = selectedWallUnit.ralCode || '';
    if (selectedWallUnit.ralNameFa !== undefined) syncPatch.ralNameFa = selectedWallUnit.ralNameFa || '';
    if (selectedWallUnit.colorAssignMode) syncPatch.colorAssignMode = selectedWallUnit.colorAssignMode;
    if (selectedWallUnit.finish) syncPatch.finish = selectedWallUnit.finish;
    if (selectedWallUnit.overlayMode) syncPatch.overlayMode = selectedWallUnit.overlayMode;
    if (selectedWallUnit.grainDirection) syncPatch.grainDirection = selectedWallUnit.grainDirection;
    if (selectedWallUnit.materialType) syncPatch.materialType = selectedWallUnit.materialType;
    if (Object.keys(syncPatch).length > 0) {
      s.setParams(syncPatch);
    }
  }, [isTargetedKitchenDoor, selectedWallUnit, s]);

  const handleApplyDoorToSelectedUnit = () => {
    if (!selectedWallUnit) return;
    pushDoorPatchToSelectedUnit({
      doorStyle: s.style,
      doorModelCode: s.doorModelCode || '',
      color: s.color,
      ralCode: s.ralCode || '',
      ralNameFa: s.ralNameFa || '',
      colorAssignMode: s.colorAssignMode || 'UNASSIGNED',
      materialType: s.materialType,
      doorMaterialId: mapMaterialTypeToDoorMatId(s.materialType, selectedWallUnit.doorMaterialId),
      grainDirection: s.grainDirection,
      finish: s.finish,
      overlayMode: s.overlayMode || s.cabDoorType || 'full_overlay',
      frameWidth: s.frameWidth,
      patternParams: s.patternParams,
      ...(!hideHardware ? { handleStyle: s.handleType } : {}),
    });
    setAppliedNotice(true);
    setTimeout(() => setAppliedNotice(false), 2000);
  };

  const handleSwitchToUnitBodyEdit = () => {
    if (typeof s.setActiveUnitEditScope === 'function') {
      s.setActiveUnitEditScope('unit');
    } else {
      s.setParam('activeUnitEditScope', 'unit');
    }
    if (s.activeTab === 'designer') {
      s.setParam('mode', 'cabinet');
    }
  };
  const [isMobile, setIsMobile] = React.useState(() => {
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

  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia('(max-width: 768px)');
    const onChange = (e) => setIsMobile(Boolean(e.matches));
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  const area = ((s.width * s.height) / 1_000_000).toFixed(3);
  const hingeCount = s.height <= 900 ? 2 : s.height <= 1600 ? 3 : s.height <= 2100 ? 4 : 5;
  const doorHingeCranking = selectBlumHingeCranking(s.overlayMode || s.cabDoorType || 'full_overlay', {
    thickness: s.thickness || 18,
    overlayLeftMm: s.overlayLeftMm,
    overlayRightMm: s.overlayRightMm,
    hingeSide: s.hingeSide || 'left',
  });

  const styleMult = STYLE_MULTIPLIERS[s.style] || 1;
  const matMult = MATERIAL_MULTIPLIERS[s.materialType] || 1;
  const estimatedUnitPrice = Math.round(Number(area) * s.basePricePerSqm * styleMult * matMult);

  // طرح ریجستری فعال و پارامترهای جاری آن
  const activePattern = DOOR_PATTERNS[s.style] || null;
  const currentParams = activePattern
    ? { ...defaultPatternParams(s.style), ...(s.patternParams?.[s.style] || {}) }
    : {};

  // لیست پویا (شامل طرح‌های سفارشی ذخیره‌شده)
  const patternList = getPatternList();
  const [showCustomBuilder, setShowCustomBuilder] = React.useState(false);

  return (
    <div
      style={
        isMobile
          ? {
              ...panelContainerStyle,
              width: '100%',
              minWidth: 0,
              height: 'auto',
              flexShrink: 0,
              borderLeft: 'none',
              borderTop: '1px solid var(--t-border)',
            }
          : panelContainerStyle
      }
    >
      <div style={headerSectionStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Sliders size={18} color="var(--t-accent-light)" />
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>طراحی تخصصی درب</h3>
        </div>
        <span style={{ fontSize: 11, background: 'var(--t-border)', padding: '2px 8px', borderRadius: 12, color: 'var(--t-text-mute)' }}>
          Door CNC
        </span>
      </div>

      <div
        style={
          isMobile
            ? { ...contentScrollStyle, overflowY: 'visible', flex: '0 0 auto' }
            : contentScrollStyle
        }
      >
        {/* بنر هدفمند ویرایش درب یونیت انتخاب‌شده در چیدمان آشپزخانه */}
        {isTargetedKitchenDoor && selectedWallUnit && (
          <div style={targetedBannerStyle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
              <strong style={{ fontSize: 12.5, color: '#fff', lineHeight: 1.4, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <DoorOpen size={13} />
                <span>در حال ویرایش دربِ: {selectedWallUnit.title}</span>
              </strong>
              <span style={{ fontSize: 10, fontFamily: 'monospace', color: '#bae6fd', flexShrink: 0 }} dir="ltr">
                {selectedWallUnit.width || 600}×{selectedWallUnit.height || 850}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={handleApplyDoorToSelectedUnit}
                style={applyUnitDoorBtnStyle}
              >
                {appliedNotice ? '✓ اعمال شد روی این یونیت' : 'تأیید و اعمال روی این یونیت'}
              </button>
              <button
                type="button"
                onClick={handleSwitchToUnitBodyEdit}
                style={switchBodyBtnStyle}
              >
                تغییر به ویرایش بدنه یونیت
              </button>
            </div>
          </div>
        )}

        {/* ۰. کاتالوگ ۳۴ مدل درب CNC پلاس چوب */}
        <PlusChoobDoorPicker
          doorModelCode={s.doorModelCode}
          onSelectDoor={(door) => {
            s.selectPlusChoobDoor(door.code);
            if (selectedWallUnit && s.activeUnitEditScope === 'door') {
              pushDoorPatchToSelectedUnit({
                doorModelCode: door.code,
                doorStyle: door.studioStyleId,
                finish: door.defaultFinish || s.finish,
                color: door.defaultColorHex || s.color,
              });
            }
          }}
          onClearDoor={() => {
            s.clearPlusChoobDoor();
            if (selectedWallUnit && s.activeUnitEditScope === 'door') {
              pushDoorPatchToSelectedUnit({ doorModelCode: '' });
            }
          }}
          stepLabel="۱. انتخاب طرح درب پلاس چوب (۳۴ مدل CNC)"
        />

        {/* ۱. مدل و سبک هندسی */}
        <div style={sectionBoxStyle}>
          <label style={labelStyle}>مدل و هندسه درب (یا انتخاب دستی):</label>
          <div style={gridModelStyle}>
            {[
              { id: 'flat', label: 'مدرن ساده' },
              { id: 'shaker', label: 'شیکر / کلاف' },
              { id: 'double_frame', label: 'قاب دوبل CNC' },
              { id: 'arch', label: 'قوس‌دار (Arch)' },
              { id: 'glass', label: 'ویترینی شیشه' },
              { id: 'fluted', label: 'کرکره‌ای / فلوت' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  s.setParams({ style: m.id, doorModelCode: '' });
                  if (selectedWallUnit && s.activeUnitEditScope === 'door') {
                    pushDoorPatchToSelectedUnit({ doorStyle: m.id, doorModelCode: '' });
                  }
                }}
                style={{
                  ...modelBtnStyle,
                  background: !s.doorModelCode && s.style === m.id ? 'var(--t-accent)' : 'var(--t-border)',
                  borderColor: !s.doorModelCode && s.style === m.id ? 'var(--t-accent-light)' : 'var(--t-border-strong)',
                  color: !s.doorModelCode && s.style === m.id ? '#fff' : 'var(--t-text-soft2)',
                  fontWeight: !s.doorModelCode && s.style === m.id ? 'bold' : 'normal',
                }}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* ۲. ابعاد خالص میلیمتری */}
        <div style={sectionBoxStyle}>
          <div style={titleRowStyle}>
            <span style={sectionTitleStyle}>۲. ابعاد و ضخامت دقیق درب (mm)</span>
            <span style={{ fontSize: 12, color: 'var(--t-accent-light)' }}>{area} m²</span>
          </div>

          <div style={{ marginBottom: 12 }}>
            <div style={sliderLabelRow}>
              <span>عرض درب:</span>
              <div style={numUnitGroup}>
                <NumericInput
                  min={80}
                  max={2400}
                  step={5}
                  value={s.width}
                  onChange={(val) => s.setParam('width', val)}
                  style={inlineNumInput}
                />
                <span>mm</span>
              </div>
            </div>
            <input
              type="range"
              min="200"
              max="900"
              step="5"
              value={Math.min(900, Math.max(200, Number(s.width) || 450))}
              onChange={(e) => s.setParam('width', +e.target.value)}
              style={rangeStyle}
            />
          </div>

          <div style={{ marginBottom: 12 }}>
            <div style={sliderLabelRow}>
              <span>ارتفاع درب:</span>
              <div style={numUnitGroup}>
                <NumericInput
                  min={100}
                  max={3600}
                  step={10}
                  value={s.height}
                  onChange={(val) => s.setParam('height', val)}
                  style={inlineNumInput}
                />
                <span>mm</span>
              </div>
            </div>
            <input
              type="range"
              min="300"
              max="2400"
              step="10"
              value={Math.min(2400, Math.max(300, Number(s.height) || 720))}
              onChange={(e) => s.setParam('height', +e.target.value)}
              style={rangeStyle}
            />
          </div>

          <div>
            <label style={labelStyle}>
              ضخامت ورق خام:
              {selectedPlusDoor ? (
                <span style={{ color: 'var(--t-accent-light)', marginRight: 6 }}>
                  (مجاز برای <bdi dir="ltr">{selectedPlusDoor.code}</bdi>:{' '}
                  <bdi dir="ltr">{selectedPlusDoor.thicknessLabelFa}</bdi>)
                </span>
              ) : null}
            </label>
            <div style={{ display: 'flex', gap: 6 }}>
              {[16, 18, 22, 25].map((t) => {
                const isAllowed = !selectedPlusDoor || selectedPlusDoor.thicknessesMm.includes(t);
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => s.setParam('thickness', t)}
                    style={{
                      flex: 1,
                      padding: '6px 0',
                      borderRadius: 6,
                      border: '1px solid',
                      borderColor: s.thickness === t ? 'var(--t-accent-light)' : 'var(--t-border-strong)',
                      background: s.thickness === t ? 'var(--t-accent-deep)' : 'var(--t-border)',
                      color: s.thickness === t ? '#fff' : 'var(--t-text)',
                      opacity: isAllowed ? 1 : 0.45,
                      cursor: 'pointer',
                      fontSize: 12,
                    }}
                  >
                    {t}mm
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* ۳. پارامترهای اختصاصی طرح‌های CNC */}
        {(s.style === 'shaker' ||
          s.style === 'glass' ||
          s.style === 'double_frame' ||
          s.style === 'arch' ||
          s.style === 'fluted') && (
          <div style={sectionBoxStyle}>
            <span style={sectionTitleStyle}>تنظیمات مهندسی CNC</span>

            {(s.style === 'shaker' || s.style === 'glass' || s.style === 'double_frame' || s.style === 'arch') && (
              <div style={{ marginBottom: 10, marginTop: 8 }}>
                <div style={sliderLabelRow}>
                  <span>عرض کلاف اصلی:</span>
                  <div style={numUnitGroup}>
                    <NumericInput
                      min={20}
                      max={200}
                      step={5}
                      value={s.frameWidth}
                      onChange={(val) => s.setParam('frameWidth', val)}
                      style={{ ...inlineNumInput, width: 54 }}
                    />
                    <span>mm</span>
                  </div>
                </div>
                <input
                  type="range"
                  min="40"
                  max="120"
                  step="5"
                  value={Math.min(120, Math.max(40, Number(s.frameWidth) || 65))}
                  onChange={(e) => s.setParam('frameWidth', +e.target.value)}
                  style={rangeStyle}
                />
              </div>
            )}

            {s.style === 'double_frame' && (
              <div style={{ marginBottom: 10 }}>
                <div style={sliderLabelRow}>
                  <span>عرض قاب پله دوم:</span>
                  <div style={numUnitGroup}>
                    <NumericInput
                      min={10}
                      max={100}
                      step={2}
                      value={s.innerFrameWidth}
                      onChange={(val) => s.setParam('innerFrameWidth', val)}
                      style={{ ...inlineNumInput, width: 54 }}
                    />
                    <span>mm</span>
                  </div>
                </div>
                <input
                  type="range"
                  min="15"
                  max="50"
                  step="2"
                  value={Math.min(50, Math.max(15, Number(s.innerFrameWidth) || 25))}
                  onChange={(e) => s.setParam('innerFrameWidth', +e.target.value)}
                  style={rangeStyle}
                />
              </div>
            )}

            {(s.style === 'double_frame' || s.style === 'arch') && (
              <div style={{ marginBottom: 10 }}>
                <div style={sliderLabelRow}>
                  <span>پخ ابزار CNC (Bevel):</span>
                  <div style={numUnitGroup}>
                    <NumericInput
                      min={0.5}
                      max={15}
                      step={0.5}
                      allowDecimal
                      value={s.bevelSize}
                      onChange={(val) => s.setParam('bevelSize', val)}
                      style={{ ...inlineNumInput, width: 50 }}
                    />
                    <span>mm</span>
                  </div>
                </div>
                <input
                  type="range"
                  min="1"
                  max="6"
                  step="0.5"
                  value={Math.min(6, Math.max(1, Number(s.bevelSize) || 3))}
                  onChange={(e) => s.setParam('bevelSize', +e.target.value)}
                  style={rangeStyle}
                />
              </div>
            )}

            {s.style === 'glass' && (
              <div style={{ marginBottom: 10 }}>
                <div style={sliderLabelRow}>
                  <span>شبکه‌بندی مولیون:</span>
                  <div style={numUnitGroup}>
                    <NumericInput
                      min={0}
                      max={10}
                      step={1}
                      value={s.mullions}
                      onChange={(val) => s.setParam('mullions', val)}
                      style={{ ...inlineNumInput, width: 46 }}
                    />
                    <span>عدد</span>
                  </div>
                </div>
                <input
                  type="range"
                  min="0"
                  max="5"
                  step="1"
                  value={Math.min(5, Math.max(0, Number(s.mullions) || 0))}
                  onChange={(e) => s.setParam('mullions', +e.target.value)}
                  style={rangeStyle}
                />
              </div>
            )}

            {s.style === 'fluted' && (
              <div style={{ marginBottom: 10 }}>
                <div style={sliderLabelRow}>
                  <span>فاصله بین شیارها:</span>
                  <div style={numUnitGroup}>
                    <NumericInput
                      min={6}
                      max={100}
                      step={2}
                      value={s.fluteSpacing}
                      onChange={(val) => s.setParam('fluteSpacing', val)}
                      style={{ ...inlineNumInput, width: 52 }}
                    />
                    <span>mm</span>
                  </div>
                </div>
                <input
                  type="range"
                  min="12"
                  max="45"
                  step="2"
                  value={Math.min(45, Math.max(12, Number(s.fluteSpacing) || 20))}
                  onChange={(e) => s.setParam('fluteSpacing', +e.target.value)}
                  style={rangeStyle}
                />
              </div>
            )}
          </div>
        )}

        {/* ۳.۵ طرح‌ساز پارامتریک — کتابخانه طرح‌های ریجستری با پارامتر زنده */}
        <div style={sectionBoxStyle}>
          <span style={sectionTitleStyle}>طرح‌ساز CNC (کتابخانه پارامتریک)</span>

          <label style={{ ...labelStyle, marginTop: 8 }}>انتخاب طرح از کتابخانه:</label>
          <select
            value={DOOR_PATTERNS[s.style] ? s.style : ''}
            onChange={(e) => {
              if (!e.target.value) return;
              s.setParams({ style: e.target.value, doorModelCode: '' });
              if (!s.patternParams?.[e.target.value]) {
                s.setParam('patternParams', {
                  ...s.patternParams,
                  [e.target.value]: defaultPatternParams(e.target.value),
                });
              }
            }}
            style={selectStyle}
          >
            <option value="">— طرح ثابت پایه —</option>
            {PATTERN_CATEGORIES.map((cat) => {
              const list = patternList.filter((p) => p.category === cat.id);
              if (!list.length) return null;
              return (
                <optgroup key={cat.id} label={cat.label}>
                  {list.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label} — ضریب {p.priceMultiplier}
                    </option>
                  ))}
                </optgroup>
              );
            })}
          </select>

          <button
            onClick={() => setShowCustomBuilder(true)}
            style={{
              marginTop: 8, width: '100%', display: 'flex', alignItems: 'center',
              justifyContent: 'center', gap: 6, background: 'var(--t-bg-row2)',
              border: '1px dashed var(--t-accent)', color: 'var(--t-accent-light)',
              borderRadius: 7, padding: '7px', fontSize: 11.5, fontWeight: 700, cursor: 'pointer',
            }}
          >
            <PlusCircle size={13} />
            <span>ساخت طرح سفارشی (ترکیب شیار/قوس/سوراخ)</span>
          </button>

          {showCustomBuilder && (
            <CustomPatternPanel
              onClose={() => setShowCustomBuilder(false)}
              onSaved={(styleId) => {
                s.setParam('style', styleId);
                setShowCustomBuilder(false);
              }}
            />
          )}

          {/* پارامترهای زنده طرح انتخاب‌شده */}
          {activePattern && (
            <div style={{ marginTop: 10 }}>
              {activePattern.params.map((p) => (
                <div key={p.key} style={{ marginBottom: 10 }}>
                  <div style={sliderLabelRow}>
                    <span>{p.label}:</span>
                    <div style={numUnitGroup}>
                      <NumericInput
                        min={p.min}
                        max={p.max}
                        step={p.step}
                        allowDecimal={p.step < 1}
                        value={p.step >= 1 ? Math.round(currentParams[p.key] ?? p.default) : (currentParams[p.key] ?? p.default)}
                        onChange={(val) =>
                          s.setParam('patternParams', {
                            ...s.patternParams,
                            [s.style]: {
                              ...defaultPatternParams(s.style),
                              ...s.patternParams?.[s.style],
                              [p.key]: val,
                            },
                          })
                        }
                        style={{ ...inlineNumInput, width: 54 }}
                      />
                      <span>{p.unit}</span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={p.min}
                    max={p.max}
                    step={p.step}
                    value={currentParams[p.key] ?? p.default}
                    onChange={(e) =>
                      s.setParam('patternParams', {
                        ...s.patternParams,
                        [s.style]: {
                          ...defaultPatternParams(s.style),
                          ...s.patternParams?.[s.style],
                          [p.key]: +e.target.value,
                        },
                      })
                    }
                    style={rangeStyle}
                  />
                </div>
              ))}
              <div style={{ fontSize: 10, color: 'var(--t-text-faint)' }}>
                شیارها و سوراخ‌ها به‌طور خودکار در DXF، کارت قطعه، نقشه تولید و قیمت اعمال می‌شوند.
              </div>
            </div>
          )}
        </div>

        {/* ۴. جنس، بافت چوب و جهت رگه */}
        <div style={sectionBoxStyle}>
          <span style={sectionTitleStyle}>متریال، چوب و پوشش</span>

          <label style={{ ...labelStyle, marginTop: 8 }}>نوع متریال رویه:</label>
          <select
            value={s.materialType}
            onChange={(e) => {
              const val = e.target.value;
              s.setParam('materialType', val);
              if (selectedWallUnit && s.activeUnitEditScope === 'door') {
                pushDoorPatchToSelectedUnit({
                  materialType: val,
                  doorMaterialId: mapMaterialTypeToDoorMatId(val, selectedWallUnit.doorMaterialId),
                });
              }
            }}
            style={selectStyle}
          >
            <option value="solid">رنگ پوششی (Polyurethane / هایگلاس)</option>
            <option value="oak">روکش چوب بلوط طبیعی (Natural Oak)</option>
            <option value="walnut">روکش چوب گردو تیره (Dark Walnut)</option>
            <option value="beech">روکش چوب راش طبیعی (Natural Beech)</option>
          </select>

          {s.materialType !== 'solid' ? (
            <div style={{ marginBottom: 10 }}>
              <label style={labelStyle}>جهت رگه چوب (راه چوب):</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  onClick={() => s.setParam('grainDirection', 'vertical')}
                  style={{
                    flex: 1,
                    padding: '6px',
                    borderRadius: 6,
                    border: '1px solid',
                    borderColor: s.grainDirection === 'vertical' ? 'var(--t-accent-light)' : 'var(--t-border-strong)',
                    background: s.grainDirection === 'vertical' ? 'var(--t-accent-deep)' : 'var(--t-border)',
                    color: s.grainDirection === 'vertical' ? '#fff' : 'var(--t-text)',
                    cursor: 'pointer',
                    fontSize: 12,
                  }}
                >
                  عمودی (راه بلند)
                </button>
                <button
                  onClick={() => s.setParam('grainDirection', 'horizontal')}
                  style={{
                    flex: 1,
                    padding: '6px',
                    borderRadius: 6,
                    border: '1px solid',
                    borderColor: s.grainDirection === 'horizontal' ? 'var(--t-accent-light)' : 'var(--t-border-strong)',
                    background: s.grainDirection === 'horizontal' ? 'var(--t-accent-deep)' : 'var(--t-border)',
                    color: s.grainDirection === 'horizontal' ? '#fff' : 'var(--t-text)',
                    cursor: 'pointer',
                    fontSize: 12,
                  }}
                >
                  افقی (راه عرضی)
                </button>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '8px 0 12px' }}>
              <label style={{ ...labelStyle, margin: 0 }}>انتخاب رنگ دستی:</label>
              <input
                type="color"
                value={s.color}
                onChange={(e) => {
                  const val = e.target.value;
                  s.setParams({
                    color: val,
                    ralCode: '',
                    ralNameFa: '',
                    colorAssignMode: 'UNASSIGNED',
                  });
                  if (selectedWallUnit && s.activeUnitEditScope === 'door') {
                    pushDoorPatchToSelectedUnit({
                      color: val,
                      ralCode: '',
                      ralNameFa: '',
                      colorAssignMode: 'UNASSIGNED',
                    });
                  }
                }}
                style={{ width: 44, height: 28, border: 'none', borderRadius: 4, cursor: 'pointer' }}
              />
              <span style={{ fontSize: 12, color: 'var(--t-text-mute)', fontFamily: 'monospace' }}>{s.color}</span>
            </div>
          )}

          <label style={labelStyle}>پوشش نهایی سطح (Finish):</label>
          <select
            value={s.finish}
            onChange={(e) => {
              const val = e.target.value;
              s.setParam('finish', val);
              if (selectedWallUnit && s.activeUnitEditScope === 'door') {
                pushDoorPatchToSelectedUnit({ finish: val });
              }
            }}
            style={selectStyle}
          >
            <option value="matte">سوپرمات (مقاوم در برابر لک)</option>
            <option value="semi_gloss">نیمه‌مات / ساتن</option>
            <option value="gloss">هایگلاس براق با انعکاس بالا</option>
          </select>
        </div>

        {/* ۴.۵ بخش اختصاصی کد رنگ استاندارد و پالت RAL */}
        <RalColorSection
          ralCode={s.ralCode}
          ralNameFa={s.ralNameFa}
          color={s.color}
          colorAssignMode={s.colorAssignMode}
          onSelectRal={(entry) => {
            const res = s.selectRalColor(entry);
            if (res && selectedWallUnit && s.activeUnitEditScope === 'door') {
              pushDoorPatchToSelectedUnit({
                ralCode: res.ralCode,
                ralNameFa: res.nameFa || '',
                color: res.hex || s.color,
                colorAssignMode: res.system || 'RAL',
              });
            }
          }}
          onCustomColor={(code, hex) => {
            s.setCustomColorCode(code, hex);
            if (selectedWallUnit && s.activeUnitEditScope === 'door') {
              pushDoorPatchToSelectedUnit({
                ralCode: String(code || '').trim(),
                ralNameFa: '',
                ...(hex ? { color: hex } : {}),
                colorAssignMode: String(code || '').trim() ? 'CUSTOM' : 'UNASSIGNED',
              });
            }
          }}
          onClearColor={() => {
            s.clearRalColor();
            if (selectedWallUnit && s.activeUnitEditScope === 'door') {
              pushDoorPatchToSelectedUnit({ ralCode: '', ralNameFa: '', colorAssignMode: 'UNASSIGNED' });
            }
          }}
          stepLabel="۳. انتخاب کد رنگ (RAL · NCS · Nova)"
        />

        {/* ۵. یراق‌آلات و گازورها (مخفی کامل در حالت بدون یراق hardwareScope === 'NONE') */}
        {!hideHardware ? (
          <div style={sectionBoxStyle}>
            <span style={sectionTitleStyle}>دستگیره و سوراخکاری گازور</span>

            <div style={{ display: 'flex', gap: 10, margin: '8px 0 10px' }}>
              <div style={{ flex: 1 }}>
                <label style={labelStyle}>نوع دستگیره:</label>
                <select
                  value={s.handleType}
                  onChange={(e) => s.setParam('handleType', e.target.value)}
                  style={selectStyle}
                >
                  <option value="bar">خطی میله‌ای مدرن</option>
                  <option value="knob">دکمه‌ای کلاسیک</option>
                  <option value="edge">پروفیلی لبه‌ای</option>
                  <option value="profile_j">پروفیل مخفی شاخه‌ای J (گولا)</option>
                  <option value="push_to_open">مگنتی فشاری (Tip-On)</option>
                  <option value="none">بدون دستگیره</option>
                </select>
              </div>
              {s.handleType !== 'none' && (
                <div style={{ flex: 1 }}>
                  <label style={labelStyle}>موقعیت دستگیره:</label>
                  <select
                    value={s.handlePos}
                    onChange={(e) => s.setParam('handlePos', e.target.value)}
                    style={selectStyle}
                  >
                    <option value="top">بالا</option>
                    <option value="middle">وسط</option>
                    <option value="bottom">پایین</option>
                  </select>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
              <div style={{ flex: 1 }}>
                <label style={labelStyle}>جهت لولا (گازور):</label>
                <select
                  value={s.hingeSide}
                  onChange={(e) => s.setParam('hingeSide', e.target.value)}
                  style={selectStyle}
                >
                  <option value="left">سمت چپ</option>
                  <option value="right">سمت راست</option>
                </select>
              </div>
              <div style={{ flex: 1 }}>
                <label style={labelStyle}>نوع اورلی (خم لولا):</label>
                <select
                  value={s.overlayMode || s.cabDoorType || 'full_overlay'}
                  onChange={(e) => {
                    const val = e.target.value;
                    s.setParam('overlayMode', val);
                    if (selectedWallUnit && s.activeUnitEditScope === 'door') {
                      pushDoorPatchToSelectedUnit({ overlayMode: val });
                    }
                  }}
                  style={selectStyle}
                >
                  <option value="full_overlay">روبند کامل (ساده 0mm)</option>
                  <option value="half_overlay">نیم‌روبند (نیم‌خم 9.5mm)</option>
                  <option value="inset">توکار (تمام‌خم 18mm)</option>
                </select>
              </div>
            </div>

            <div style={{ ...specBadgeStyle, marginTop: 10, flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Layers size={14} color="var(--t-accent-light)" />
                <span>تعداد لولای پیشنهادی: <strong>{hingeCount} عدد گازور ۳۵mm</strong></span>
              </div>
              <div style={{ fontSize: 11, color: '#c4b5fd' }}>
                مدل بلوم: <strong>{doorHingeCranking.labelFa}</strong>{' '}
                <bdi dir="ltr">({doorHingeCranking.code})</bdi>
              </div>
            </div>
          </div>
        ) : (
          <div style={sectionBoxStyle}>
            <label style={labelStyle}>نوع قرارگیری درب روی یونیت (اورلی):</label>
            <select
              value={s.overlayMode || s.cabDoorType || 'full_overlay'}
              onChange={(e) => {
                const val = e.target.value;
                s.setParam('overlayMode', val);
                if (selectedWallUnit && s.activeUnitEditScope === 'door') {
                  pushDoorPatchToSelectedUnit({ overlayMode: val });
                }
              }}
              style={selectStyle}
            >
              <option value="full_overlay">روبند کامل</option>
              <option value="half_overlay">نیم‌روبند</option>
              <option value="inset">توکار (Inset)</option>
            </select>
          </div>
        )}

        {/* ۶. خروجی CNC DXF */}
        <div style={sectionBoxStyle}>
          <button
            onClick={() => downloadDoorDXF(s)}
            style={cncBtnStyle}
            title="دانلود فایل DXF لایه‌بندی‌شده شامل خط برش دور، خطوط ابزار قاب و سوراخ گازور ۳۵mm"
          >
            <Download size={16} />
            <span>خروجی CNC دستگاه (فایل DXF)</span>
          </button>
        </div>

        {/* ۷. افزودن به سبد سفارش پروژه */}
        <div style={{ ...sectionBoxStyle, background: 'rgba(14, 165, 233, 0.08)', borderColor: 'var(--t-accent)' }}>
          <div style={titleRowStyle}>
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--t-accent-light)' }}>قیمت برآورد واحد:</span>
            <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--t-success-light)' }}>
              {estimatedUnitPrice.toLocaleString('fa-IR')} تومان
            </span>
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', background: 'var(--t-bg-panel)', borderRadius: 6, border: '1px solid var(--t-border-strong)' }}>
              <button
                onClick={() => s.setParam('quantity', Math.max(1, s.quantity - 1))}
                style={qtyBtnStyle}
              >
                -
              </button>
              <span style={{ width: 36, textAlign: 'center', fontSize: 13, fontWeight: 'bold' }}>
                {s.quantity}
              </span>
              <button
                onClick={() => s.setParam('quantity', s.quantity + 1)}
                style={qtyBtnStyle}
              >
                +
              </button>
            </div>

            <button
              type="button"
              onClick={s.addToOrder}
              style={addToCartBtnStyle}
            >
              <PlusCircle size={16} />
              <span>افزودن به لیست سفارش</span>
            </button>
          </div>

          {isEmbedded && (
            <div style={embedCueStyle}>
              برای انتقال درب/یونیت و کد رنگ RAL به سفارش کاردو، دکمهٔ «افزودن به لیست سفارش» را بزنید.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const panelContainerStyle = {
  width: '100%',
  minWidth: 0,
  flex: 1,
  minHeight: 0,
  background: 'var(--t-bg-deep)',
  color: 'var(--t-text)',
  display: 'flex',
  flexDirection: 'column',
  direction: 'rtl',
  fontFamily: 'inherit',
  userSelect: 'none',
};

const targetedBannerStyle = {
  background: '#0f2942',
  border: '1px solid #38bdf8',
  borderRadius: 9,
  padding: '10px 11px',
  flexShrink: 0,
};

const applyUnitDoorBtnStyle = {
  flex: 1,
  padding: '6px 9px',
  borderRadius: 6,
  border: 'none',
  background: '#10b981',
  color: '#fff',
  fontSize: 11.5,
  fontWeight: 800,
  cursor: 'pointer',
};

const switchBodyBtnStyle = {
  padding: '6px 9px',
  borderRadius: 6,
  border: '1px solid rgba(148, 163, 184, 0.45)',
  background: '#1e293b',
  color: '#e2e8f0',
  fontSize: 11,
  fontWeight: 700,
  cursor: 'pointer',
};

const headerSectionStyle = {
  padding: '14px 16px',
  borderBottom: '1px solid var(--t-border)',
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  background: 'var(--t-bg-row)',
};

const contentScrollStyle = {
  flex: 1,
  overflowY: 'auto',
  padding: '12px 14px',
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
};

const sectionBoxStyle = {
  background: 'var(--t-bg-panel)',
  border: '0.5px solid var(--t-border)',
  borderRadius: 14,
  padding: 12,
  flexShrink: 0,
};

const titleRowStyle = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  marginBottom: 8,
};

const sectionTitleStyle = {
  fontSize: 13,
  fontWeight: 700,
  color: 'var(--t-text-mute)',
};

const labelStyle = {
  display: 'block',
  fontSize: 12,
  color: 'var(--t-text-mute)',
  marginBottom: 6,
};

const sliderLabelRow = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  fontSize: 12,
  marginBottom: 4,
  color: 'var(--t-text-soft2)',
};

const numUnitGroup = {
  display: 'flex',
  alignItems: 'center',
  gap: 4,
  fontSize: 11,
  fontWeight: 700,
  color: 'var(--t-text)',
};

const inlineNumInput = {
  width: 60,
  padding: '2px 5px',
  borderRadius: 5,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-deep)',
  color: 'var(--t-text)',
  fontSize: 11.5,
  fontWeight: 700,
  textAlign: 'center',
  outline: 'none',
};

const rangeStyle = {
  width: '100%',
  accentColor: 'var(--t-accent)',
  cursor: 'pointer',
};

const selectStyle = {
  width: '100%',
  padding: '7px 8px',
  borderRadius: 6,
  background: 'var(--t-border)',
  color: 'var(--t-text)',
  border: '1px solid var(--t-border-strong)',
  fontSize: 12,
  outline: 'none',
};

const gridModelStyle = {
  display: 'grid',
  gridTemplateColumns: 'repeat(2, 1fr)',
  gap: 6,
};

const modelBtnStyle = {
  padding: '8px 6px',
  borderRadius: 6,
  border: '1px solid var(--t-border-strong)',
  cursor: 'pointer',
  fontSize: 11,
  textAlign: 'center',
  transition: 'all 0.15s ease',
};

const specBadgeStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '6px 10px',
  background: 'var(--t-border)',
  borderRadius: 6,
  fontSize: 12,
  color: 'var(--t-text-soft2)',
};

const cncBtnStyle = {
  width: '100%',
  padding: '10px 12px',
  borderRadius: 6,
  border: 'none',
  background: 'var(--t-success)',
  color: '#fff',
  fontWeight: 'bold',
  fontSize: 13,
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 8,
  boxShadow: '0 4px 12px rgba(16, 185, 129, 0.25)',
};

const addToCartBtnStyle = {
  flex: 1,
  padding: '9px 12px',
  borderRadius: 6,
  border: 'none',
  background: 'var(--t-warning-light)',
  color: 'var(--t-bg-panel)',
  fontWeight: 'bold',
  fontSize: 13,
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
};

const qtyBtnStyle = {
  width: 28,
  height: 32,
  border: 'none',
  background: 'transparent',
  color: '#fff',
  fontSize: 15,
  cursor: 'pointer',
};

const embedCueStyle = {
  marginTop: 8,
  padding: '6px 8px',
  borderRadius: 6,
  background: 'rgba(56, 189, 248, 0.12)',
  border: '1px solid rgba(56, 189, 248, 0.35)',
  color: 'var(--t-accent-light)',
  fontSize: 11,
  lineHeight: 1.5,
};
