import React from 'react';
import { useDoorStore, isEmbeddedKardoWizardMode } from '../store/useDoorStore';
import { calculateCabinetParts } from '../utils/cutlistCalculator';
import { downloadCabinetSideDXF } from '../utils/exportDxf';
import { PlusChoobDoorPicker } from './PlusChoobDoorPicker';
import { RalColorSection } from './RalColorSection';
import { NumericInput } from './NumericInput';
import {
  Box,
  Scissors,
  PlusCircle,
  Download,
} from 'lucide-react';

export function CabinetControls() {
  const s = useDoorStore();
  const isEmbedded = isEmbeddedKardoWizardMode();
  const hideHardware = s.hardwareScope === 'NONE';
  const toggleCncBoring = () => {
    const next = !s.cncBoringEnabled;
    if (typeof s.setCncBoringEnabled === 'function') {
      s.setCncBoringEnabled(next);
    } else {
      s.setParam('cncBoringEnabled', next);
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

  const cutlistInfo = calculateCabinetParts(s);
  const totalArea = cutlistInfo.totalArea;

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
          <Box size={18} color="var(--t-accent-light)" />
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>یونیت پیشرفته کابینت</h3>
        </div>
        <span style={{ fontSize: 11, background: 'var(--t-border)', padding: '2px 8px', borderRadius: 12, color: 'var(--t-text-mute)' }}>
          Carcass Pro
        </span>
      </div>

      <div
        style={
          isMobile
            ? { ...contentScrollStyle, overflowY: 'visible', flex: '0 0 auto' }
            : contentScrollStyle
        }
      >
        {/* ۱. نوع یونیت و ساختار بالا/پایین */}
        <div style={sectionBoxStyle}>
          <span style={sectionTitleStyle}>نوع یونیت و کاربری</span>

          <div style={{ display: 'flex', gap: 6, margin: '8px 0 10px' }}>
            <button
              onClick={() => s.setParam('cabType', 'base')}
              style={{
                ...choiceBtn,
                background: s.cabType === 'base' ? 'var(--t-accent)' : 'var(--t-border)',
                borderColor: s.cabType === 'base' ? 'var(--t-accent-light)' : 'var(--t-border-strong)',
                color: s.cabType === 'base' ? '#fff' : 'var(--t-text)',
              }}
            >
              کابینت زمینی (پایه‌دار)
            </button>
            <button
              onClick={() => s.setParam('cabType', 'wall')}
              style={{
                ...choiceBtn,
                background: s.cabType === 'wall' ? 'var(--t-accent)' : 'var(--t-border)',
                borderColor: s.cabType === 'wall' ? 'var(--t-accent-light)' : 'var(--t-border-strong)',
                color: s.cabType === 'wall' ? '#fff' : 'var(--t-text)',
              }}
            >
              کابینت دیواری / هوایی
            </button>
          </div>

          {s.cabType === 'base' && (
            <div style={{ marginBottom: 10 }}>
              <div style={sliderLabelRow}>
                <span>ارتفاع پاخور / پایه:</span>
                <div style={numUnitGroup}>
                  <NumericInput
                    min={0}
                    max={500}
                    step={5}
                    value={s.plinthHeight}
                    onChange={(val) => s.setParam('plinthHeight', val)}
                    style={inlineNumInput}
                  />
                  <span>mm</span>
                </div>
              </div>
              <input
                type="range"
                min="60"
                max="160"
                step="5"
                value={Math.min(160, Math.max(60, Number(s.plinthHeight) || 100))}
                onChange={(e) => s.setParam('plinthHeight', +e.target.value)}
                style={rangeStyle}
              />
            </div>
          )}

          <div>
            <label style={labelStyle}>ساختار سقف یونیت:</label>
            <select
              value={s.topConstruction}
              onChange={(e) => s.setParam('topConstruction', e.target.value)}
              style={selectStyle}
            >
              <option value="stretchers">قیدهای دوبل ۱۰۰mm (صرفه‌جویی ورق / زمینی)</option>
              <option value="full_top">سقف کامل MDF (مقاومت بالا / دیواری)</option>
            </select>
          </div>
        </div>

        {/* ۲. ابعاد خارجی باکس */}
        <div style={sectionBoxStyle}>
          <div style={titleRowStyle}>
            <span style={sectionTitleStyle}>ابعاد خارجی باکس (mm)</span>
            <span style={{ fontSize: 12, color: 'var(--t-accent-light)' }}>{totalArea} m²</span>
          </div>

          <div style={{ marginBottom: 10 }}>
            <div style={sliderLabelRow}>
              <span>عرض کل (W):</span>
              <div style={numUnitGroup}>
                <NumericInput
                  min={50}
                  max={10000}
                  step={10}
                  value={s.cabWidth}
                  onChange={(val) => s.setParam('cabWidth', val)}
                  style={inlineNumInput}
                />
                <span>mm</span>
              </div>
            </div>
            <input
              type="range"
              min="300"
              max="1400"
              step="10"
              value={Math.min(1400, Math.max(300, Number(s.cabWidth) || 600))}
              onChange={(e) => s.setParam('cabWidth', +e.target.value)}
              style={rangeStyle}
            />
          </div>

          <div style={{ marginBottom: 10 }}>
            <div style={sliderLabelRow}>
              <span>ارتفاع کل شامل پایه (H):</span>
              <div style={numUnitGroup}>
                <NumericInput
                  min={100}
                  max={5000}
                  step={10}
                  value={s.cabHeight}
                  onChange={(val) => s.setParam('cabHeight', val)}
                  style={inlineNumInput}
                />
                <span>mm</span>
              </div>
            </div>
            <input
              type="range"
              min="400"
              max="2400"
              step="10"
              value={Math.min(2400, Math.max(400, Number(s.cabHeight) || 850))}
              onChange={(e) => s.setParam('cabHeight', +e.target.value)}
              style={rangeStyle}
            />
          </div>

          <div style={{ marginBottom: 10 }}>
            <div style={sliderLabelRow}>
              <span>عمق کل (D):</span>
              <div style={numUnitGroup}>
                <NumericInput
                  min={50}
                  max={3000}
                  step={10}
                  value={s.cabDepth}
                  onChange={(val) => s.setParam('cabDepth', val)}
                  style={inlineNumInput}
                />
                <span>mm</span>
              </div>
            </div>
            <input
              type="range"
              min="280"
              max="700"
              step="10"
              value={Math.min(700, Math.max(280, Number(s.cabDepth) || 560))}
              onChange={(e) => s.setParam('cabDepth', +e.target.value)}
              style={rangeStyle}
            />
          </div>

          <div>
            <label style={labelStyle}>ضخامت ورق بدنه:</label>
            <div style={{ display: 'flex', gap: 6 }}>
              {[16, 18].map((t) => (
                <button
                  key={t}
                  onClick={() => s.setParam('cabThickness', t)}
                  style={{
                    flex: 1,
                    padding: '6px 0',
                    borderRadius: 6,
                    border: '1px solid',
                    borderColor: s.cabThickness === t ? 'var(--t-accent-light)' : 'var(--t-border-strong)',
                    background: s.cabThickness === t ? 'var(--t-accent-deep)' : 'var(--t-border)',
                    color: s.cabThickness === t ? '#fff' : 'var(--t-text)',
                    cursor: 'pointer',
                    fontSize: 12,
                  }}
                >
                  {t}mm
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* ۳. نمای جلو: تک لنگه، دو لنگه یا کشوها */}
        <div style={sectionBoxStyle}>
          <span style={sectionTitleStyle}>نوع نمای جلو و بازشو</span>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, margin: '8px 0 10px' }}>
            <button
              onClick={() => s.setParam('frontType', 'door_single')}
              style={{
                ...choiceBtn,
                background: s.frontType === 'door_single' ? 'var(--t-accent)' : 'var(--t-border)',
                borderColor: s.frontType === 'door_single' ? 'var(--t-accent-light)' : 'var(--t-border-strong)',
                color: s.frontType === 'door_single' ? '#fff' : 'var(--t-text)',
                fontSize: 11,
              }}
            >
              درب تک‌لنگه
            </button>
            <button
              onClick={() => s.setParam('frontType', 'door_double')}
              style={{
                ...choiceBtn,
                background: s.frontType === 'door_double' ? 'var(--t-accent)' : 'var(--t-border)',
                borderColor: s.frontType === 'door_double' ? 'var(--t-accent-light)' : 'var(--t-border-strong)',
                color: s.frontType === 'door_double' ? '#fff' : 'var(--t-text)',
                fontSize: 11,
              }}
            >
              درب دو‌لنگه
            </button>
            <button
              onClick={() => s.setParam('frontType', 'drawers')}
              style={{
                ...choiceBtn,
                background: s.frontType === 'drawers' ? 'var(--t-accent)' : 'var(--t-border)',
                borderColor: s.frontType === 'drawers' ? 'var(--t-accent-light)' : 'var(--t-border-strong)',
                color: s.frontType === 'drawers' ? '#fff' : 'var(--t-text)',
                fontSize: 11,
              }}
            >
              یونیت کشو
            </button>
          </div>

          {s.frontType === 'drawers' && (
            <div style={{ marginBottom: 10 }}>
              <div style={sliderLabelRow}>
                <span>تعداد کشوها:</span>
                <strong style={{ color: 'var(--t-accent-light)' }}>{s.drawerCount} کشو</strong>
              </div>
              <input
                type="range"
                min="1"
                max="4"
                step="1"
                value={s.drawerCount}
                onChange={(e) => s.setParam('drawerCount', +e.target.value)}
                style={rangeStyle}
              />
            </div>
          )}

          {!hideHardware && s.frontType === 'door_single' && (
            <div style={{ marginBottom: 10 }}>
              <label style={labelStyle}>جهت لولای درب:</label>
              <select
                value={s.hingeSide}
                onChange={(e) => s.setParam('hingeSide', e.target.value)}
                style={selectStyle}
              >
                <option value="left">سمت چپ</option>
                <option value="right">سمت راست</option>
              </select>
            </div>
          )}

          <div style={{ marginBottom: 10 }}>
            <div style={sliderLabelRow}>
              <span>{s.frontType === 'drawers' ? 'میزان بیرون کشیدن کشوها:' : 'زاویه باز شدن درب:'}</span>
              <strong style={{ color: 'var(--t-success)' }}>{s.cabOpenAngle}°</strong>
            </div>
            <input
              type="range"
              min="0"
              max="110"
              step="1"
              value={s.cabOpenAngle}
              onChange={(e) => s.setParam('cabOpenAngle', +e.target.value)}
              style={{ ...rangeStyle, accentColor: 'var(--t-success)' }}
            />
          </div>

          <div>
            <label style={labelStyle}>نوع قرارگیری درب روی یونیت (اورلی):</label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 5 }}>
              {[
                { id: 'full_overlay', label: 'روبند کامل' },
                { id: 'half_overlay', label: 'نیم‌روبند' },
                { id: 'inset', label: 'توکار (Inset)' },
                { id: 'custom', label: 'سفارشی (mm)' },
              ].map((m) => {
                const active = (s.overlayMode || s.cabDoorType) === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => s.setParam('overlayMode', m.id)}
                    style={{
                      ...choiceBtn,
                      padding: '6px 4px',
                      fontSize: 11,
                      background: active ? 'var(--t-accent)' : 'var(--t-border)',
                      borderColor: active ? 'var(--t-accent-light)' : 'var(--t-border-strong)',
                      color: active ? '#fff' : 'var(--t-text)',
                      fontWeight: active ? 700 : 500,
                    }}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          {!hideHardware && (
            <div style={{ marginTop: 10, display: 'flex', gap: 10 }}>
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
                  <option value="profile_j">پروفیل مخفی J (گولا)</option>
                  <option value="push_to_open">مگنتی فشاری (Tip-On)</option>
                  <option value="none">بدون دستگیره</option>
                </select>
              </div>
              {s.handleType !== 'none' && s.handleType !== 'profile_j' && s.handleType !== 'push_to_open' && (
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
          )}
        </div>

        {/* ۳.۲ ساختار و اورلی (Polyboard) — تنظیمات دقیق اورلی، اولویت اتصال بدنه و فیبر پشت + پیش‌نمایش زنده */}
        <div style={{ ...sectionBoxStyle, borderColor: 'rgba(56, 189, 248, 0.35)' }}>
          <div style={titleRowStyle}>
            <span style={{ ...sectionTitleStyle, color: 'var(--t-accent-light)' }}>
              ساختار و اورلی (Polyboard)
            </span>
            {!hideHardware && (
              <span style={{ fontSize: 10, padding: '2px 6px', borderRadius: 4, background: 'rgba(124,58,237,0.16)', color: '#c4b5fd', fontWeight: 700 }}>
                {cutlistInfo.hardware.hingeCranking?.shortLabelFa || 'ساده ۰mm'}
              </span>
            )}
          </div>

          {/* درز پیرامونی و درز وسط دولنگه */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 8 }}>
            <label style={{ fontSize: 11, color: 'var(--t-text-mute)' }}>
              <span>درز پیرامونی (mm):</span>
              <NumericInput
                min={0}
                max={20}
                step={0.5}
                allowDecimal
                value={s.insetGapMm ?? s.cabDoorGap ?? 2}
                onChange={(val) => s.setParam('insetGapMm', val)}
                style={{ ...selectStyle, marginTop: 3 }}
              />
            </label>
            <label style={{ fontSize: 11, color: 'var(--t-text-mute)' }}>
              <span>درز بین دولنگه (mm):</span>
              <NumericInput
                min={0}
                max={20}
                step={0.5}
                allowDecimal
                value={s.centerGapMm ?? 3}
                onChange={(val) => s.setParam('centerGapMm', val)}
                style={{ ...selectStyle, marginTop: 3 }}
              />
            </label>
          </div>

          {/* اورلی میلی‌متری چهار ضلع در حالت سفارشی */}
          {(s.overlayMode || s.cabDoorType) === 'custom' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6, marginBottom: 8, padding: 8, borderRadius: 6, background: 'var(--t-border)' }}>
              {[
                { key: 'overlayLeftMm', label: 'اورلی چپ (mm)' },
                { key: 'overlayRightMm', label: 'اورلی راست (mm)' },
                { key: 'overlayTopMm', label: 'اورلی بالا (mm)' },
                { key: 'overlayBottomMm', label: 'اورلی پایین (mm)' },
              ].map((f) => (
                <label key={f.key} style={{ fontSize: 10.5, color: 'var(--t-text-mute)' }}>
                  <span>{f.label}:</span>
                  <NumericInput
                    min={-15}
                    max={60}
                    step={0.5}
                    allowDecimal
                    allowNegative
                    value={s[f.key] ?? 16}
                    onChange={(val) => s.setParam(f.key, val)}
                    style={{ ...selectStyle, marginTop: 2, padding: '4px 6px' }}
                  />
                </label>
              ))}
            </div>
          )}

          {/* اولویت اتصال سقف و کف نسبت به دیواره‌ها */}
          <div style={{ marginBottom: 8 }}>
            <label style={labelStyle}>اولویت اتصال سقف (Top Priority):</label>
            <div style={{ display: 'flex', gap: 5 }}>
              {[
                { id: 'between_sides', label: 'توکار بین دیواره‌ها' },
                { id: 'over_sides', label: 'روکار روی دیواره‌ها' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => s.setParam('topPriority', opt.id)}
                  style={{
                    ...choiceBtn,
                    padding: '5px 4px',
                    fontSize: 10.5,
                    background: (s.topPriority || 'between_sides') === opt.id ? 'var(--t-accent-deep)' : 'var(--t-border)',
                    borderColor: (s.topPriority || 'between_sides') === opt.id ? 'var(--t-accent-light)' : 'var(--t-border-strong)',
                    color: (s.topPriority || 'between_sides') === opt.id ? '#fff' : 'var(--t-text)',
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div style={{ marginBottom: 8 }}>
            <label style={labelStyle}>اولویت اتصال کف (Bottom Priority):</label>
            <div style={{ display: 'flex', gap: 5 }}>
              {[
                { id: 'between_sides', label: 'توکار بین دیواره‌ها' },
                { id: 'under_sides', label: 'کف زیر دیواره‌ها' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => s.setParam('bottomPriority', opt.id)}
                  style={{
                    ...choiceBtn,
                    padding: '5px 4px',
                    fontSize: 10.5,
                    background: (s.bottomPriority || 'between_sides') === opt.id ? 'var(--t-accent-deep)' : 'var(--t-border)',
                    borderColor: (s.bottomPriority || 'between_sides') === opt.id ? 'var(--t-accent-light)' : 'var(--t-border-strong)',
                    color: (s.bottomPriority || 'between_sides') === opt.id ? '#fff' : 'var(--t-text)',
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* ساختار فیبر پشت */}
          <div style={{ marginBottom: 8 }}>
            <label style={labelStyle}>ساختار فیبر پشت (Back Construction):</label>
            <select
              value={s.backConstruction || 'grooved'}
              onChange={(e) => s.setParam('backConstruction', e.target.value)}
              style={selectStyle}
            >
              <option value="grooved">شیارخورده ۳-۴ میل (شیار CNC خودکار روی بدنه)</option>
              <option value="rebated">فاق‌دار / لبه پله (CNC Rebate)</option>
              <option value="overlay_nailed">روکوب پشت بدنه (بدون شیار CNC روی دیواره‌ها)</option>
              <option value="inset">توکار داخل کادر (بدون شیار CNC)</option>
            </select>
          </div>

          {/* عقب‌نشینی طبقه از لبه جلو */}
          <div style={{ marginBottom: 10 }}>
            <div style={sliderLabelRow}>
              <span>عقب‌نشینی طبقه از جلو (Setback):</span>
              <div style={numUnitGroup}>
                <NumericInput
                  min={0}
                  max={100}
                  step={2}
                  value={s.shelfSetbackMm ?? 10}
                  onChange={(val) => s.setParam('shelfSetbackMm', val)}
                  style={{ ...inlineNumInput, width: 50 }}
                />
                <span>mm</span>
              </div>
            </div>
            <input
              type="range"
              min="0"
              max="60"
              step="2"
              value={Math.min(60, Math.max(0, Number(s.shelfSetbackMm ?? 10)))}
              onChange={(e) => s.setParam('shelfSetbackMm', +e.target.value)}
              style={rangeStyle}
            />
          </div>

          {/* پیش‌نمایش زنده ابعادی، لولای بلوم و نقشه اتصال */}
          <div
            style={{
              background: 'rgba(15, 23, 42, 0.55)',
              border: '1px solid var(--t-border-strong)',
              borderRadius: 7,
              padding: '8px 10px',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <svg width="78" height="58" viewBox="0 0 78 58" style={{ flexShrink: 0 }}>
                {/* بدنه و اولویت اتصال سقف/کف */}
                <rect
                  x={s.topPriority === 'over_sides' ? 6 : 14}
                  y="4"
                  width={s.topPriority === 'over_sides' ? 66 : 50}
                  height="8"
                  fill="#64748b"
                  rx="1"
                />
                <rect
                  x={s.bottomPriority === 'under_sides' ? 6 : 14}
                  y="46"
                  width={s.bottomPriority === 'under_sides' ? 66 : 50}
                  height="8"
                  fill="#64748b"
                  rx="1"
                />
                <rect
                  x="6"
                  y={s.topPriority === 'over_sides' ? 12 : 4}
                  width="8"
                  height={
                    50 -
                    (s.topPriority === 'over_sides' ? 8 : 0) -
                    (s.bottomPriority === 'under_sides' ? 8 : 0)
                  }
                  fill="#94a3b8"
                  rx="1"
                />
                <rect
                  x="64"
                  y={s.topPriority === 'over_sides' ? 12 : 4}
                  width="8"
                  height={
                    50 -
                    (s.topPriority === 'over_sides' ? 8 : 0) -
                    (s.bottomPriority === 'under_sides' ? 8 : 0)
                  }
                  fill="#94a3b8"
                  rx="1"
                />
                {/* خط نمایش اورلی درب */}
                <rect
                  x={
                    (s.overlayMode || s.cabDoorType) === 'inset'
                      ? 16
                      : (s.overlayMode || s.cabDoorType) === 'half_overlay'
                        ? 10
                        : 7
                  }
                  y={(s.overlayMode || s.cabDoorType) === 'inset' ? 14 : 6}
                  width={
                    (s.overlayMode || s.cabDoorType) === 'inset'
                      ? 46
                      : (s.overlayMode || s.cabDoorType) === 'half_overlay'
                        ? 58
                        : 64
                  }
                  height={(s.overlayMode || s.cabDoorType) === 'inset' ? 30 : 46}
                  fill="rgba(56, 189, 248, 0.25)"
                  stroke="#38bdf8"
                  strokeWidth="1.6"
                  rx="2"
                />
              </svg>
              <div style={{ flex: 1, fontSize: 11, lineHeight: 1.55 }}>
                <div style={{ color: 'var(--t-text)', fontWeight: 700 }}>
                  ابعاد محاسبه‌شده نما:{' '}
                  <bdi dir="ltr" style={{ color: 'var(--t-accent-light)' }}>
                    {cutlistInfo.frontDimensions?.singleDoorW} × {cutlistInfo.frontDimensions?.totalFrontH} mm
                  </bdi>
                  {s.frontType === 'door_double' && ' (هر لنگه)'}
                </div>
                {!hideHardware && (
                  <div style={{ color: '#c4b5fd', fontSize: 10.5 }}>
                    لولای بلوم: <strong>{cutlistInfo.hardware.hingeCranking?.labelFa}</strong>{' '}
                    <bdi dir="ltr">({cutlistInfo.hardware.hingeCranking?.code})</bdi>
                  </div>
                )}
                <div style={{ color: 'var(--t-text-mute)', fontSize: 10.5 }}>
                  شیار پشت CNC:{' '}
                  <strong style={{ color: (s.backConstruction || 'grooved') === 'grooved' || s.backConstruction === 'rebated' ? '#a78bfa' : '#34d399' }}>
                    {(s.backConstruction || 'grooved') === 'grooved'
                      ? 'فعال (شیار روی دیواره و کف)'
                      : s.backConstruction === 'rebated'
                        ? 'فعال (فاق پله CNC)'
                        : 'غیرفعال (بدون CNC روی بدنه)'}
                  </strong>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ۳.۵ انتخاب مدل درب CNC پلاس چوب + کد رنگ استاندارد RAL (همگام با نمای ۳D) */}
        <PlusChoobDoorPicker
          doorModelCode={s.doorModelCode}
          onSelectDoor={(door) => s.selectPlusChoobDoor(door.code)}
          onClearDoor={() => s.clearPlusChoobDoor()}
          compact
          stepLabel="طرح درب CNC پلاس چوب (۳۴ مدل)"
        />

        <RalColorSection
          ralCode={s.ralCode}
          ralNameFa={s.ralNameFa}
          color={s.color}
          colorAssignMode={s.colorAssignMode}
          onSelectRal={(entry) => s.selectRalColor(entry)}
          onCustomColor={(code, hex) => s.setCustomColorCode(code, hex)}
          onClearColor={() => s.clearRalColor()}
          stepLabel="کد رنگ (RAL · NCS · Nova)"
        />

        {/* ۴. معماری داخلی: طبقات و پارتیشن */}
        <div style={sectionBoxStyle}>
          <span style={sectionTitleStyle}>معماری داخلی یونیت</span>

          <div style={{ margin: '8px 0 10px' }}>
            <div style={sliderLabelRow}>
              <span>تعداد طبقات متحرک:</span>
              <div style={numUnitGroup}>
                <NumericInput
                  min={0}
                  max={12}
                  step={1}
                  value={s.shelvesCount}
                  onChange={(val) => s.setParam('shelvesCount', val)}
                  style={{ ...inlineNumInput, width: 46 }}
                />
                <span>طبقه</span>
              </div>
            </div>
            <input
              type="range"
              min="0"
              max="5"
              step="1"
              value={Math.min(5, Math.max(0, Number(s.shelvesCount) || 0))}
              onChange={(e) => s.setParam('shelvesCount', +e.target.value)}
              style={rangeStyle}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <label style={{ ...labelStyle, margin: 0 }}>دیواره وسط (پارتیشن):</label>
            <button
              onClick={() => s.setParam('hasPartition', !s.hasPartition)}
              style={{
                padding: '4px 12px',
                borderRadius: 6,
                border: '1px solid',
                borderColor: s.hasPartition ? 'var(--t-accent-light)' : 'var(--t-border-strong)',
                background: s.hasPartition ? 'var(--t-accent)' : 'var(--t-border)',
                color: s.hasPartition ? '#fff' : 'var(--t-text)',
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              {s.hasPartition ? 'فعال (دارد)' : 'بدون دیواره'}
            </button>
          </div>
        </div>

        {/* ۵. ابزارهای دیداری سه‌بعدی (نمای انفجاری و اندازه‌گذاری) */}
        <div style={sectionBoxStyle}>
          <span style={sectionTitleStyle}>ابزارهای گرافیکی و بازرسی</span>

          <div style={{ margin: '8px 0 10px' }}>
            <div style={sliderLabelRow}>
              <span>نمای انفجاری (Exploded View):</span>
              <div style={numUnitGroup}>
                <NumericInput
                  min={0}
                  max={100}
                  step={5}
                  value={s.explodedView}
                  onChange={(val) => s.setParam('explodedView', val)}
                  style={{ ...inlineNumInput, width: 48, color: 'var(--t-warning-light)' }}
                />
                <span style={{ color: 'var(--t-warning-light)' }}>%</span>
              </div>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              step="5"
              value={s.explodedView}
              onChange={(e) => s.setParam('explodedView', +e.target.value)}
              style={{ ...rangeStyle, accentColor: 'var(--t-warning-light)' }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontSize: 12, color: 'var(--t-text-mute)' }}>خطوط اندازه سه‌بعدی روی مدل:</span>
            <button
              type="button"
              onClick={() => s.setParam('show3DDimensions', !s.show3DDimensions)}
              style={{
                padding: '4px 12px',
                borderRadius: 6,
                border: '1px solid',
                borderColor: s.show3DDimensions ? 'var(--t-accent-light)' : 'var(--t-border-strong)',
                background: s.show3DDimensions ? 'var(--t-accent)' : 'var(--t-border)',
                color: s.show3DDimensions ? '#fff' : 'var(--t-text)',
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              {s.show3DDimensions ? 'روشن' : 'خاموش'}
            </button>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              paddingTop: 8,
              borderTop: '1px dashed var(--t-border-strong)',
            }}
            title="در حالت خاموش فقط طرح درب، قوس، شیار و برش داخلی به CNC می‌رود"
          >
            <span style={{ fontSize: 11.5, color: 'var(--t-text-soft2)', fontWeight: 600 }}>
              سوراخ‌کاری CNC (لولا و پین):
            </span>
            <button
              type="button"
              onClick={toggleCncBoring}
              title="در حالت خاموش فقط طرح درب، قوس، شیار و برش داخلی به CNC می‌رود"
              style={{
                padding: '4px 11px',
                borderRadius: 6,
                border: '1px solid',
                borderColor: s.cncBoringEnabled ? '#8b5cf6' : 'var(--t-border-strong)',
                background: s.cncBoringEnabled ? '#7c3aed' : 'var(--t-border)',
                color: s.cncBoringEnabled ? '#fff' : 'var(--t-text-mute)',
                fontSize: 11.5,
                fontWeight: 700,
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              {s.cncBoringEnabled ? 'روشن' : 'خاموش'}
            </button>
          </div>
        </div>

        {/* ۶. لیست برش آنی و متراژ نوار PVC */}
        <div style={sectionBoxStyle}>
          <div style={titleRowStyle}>
            <span style={sectionTitleStyle}>لیست قطعات برش و نوار PVC</span>
            <Scissors size={14} color="var(--t-warning-light)" />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12, marginTop: 6 }}>
            {cutlistInfo.parts.map((p, idx) => (
              <div key={idx} style={cutlistRowStyle}>
                <span>{p.name} ({p.count} عدد):</span>
                <strong>{p.length} × {p.width} mm</strong>
              </div>
            ))}
          </div>

          <div style={{ borderTop: '1px dashed var(--t-border-strong)', paddingTop: 8, marginTop: 8, fontSize: 12, color: 'var(--t-accent-light)' }}>
            <div>نوار PVC دو میل (۲mm): <strong>{cutlistInfo.totalPvc2mm} متر</strong></div>
            <div>نوار PVC یک میل (۱mm): <strong>{cutlistInfo.totalPvc1mm} متر</strong></div>
          </div>
        </div>

        {/* خروجی CNC دیواره یونیت */}
        <div style={sectionBoxStyle}>
          <button
            onClick={() => downloadCabinetSideDXF(s)}
            style={cncBtnStyle}
            title="دانلود فایل DXF دیواره یونیت شامل شیار فیبر پشت و سوراخ‌های پایه‌لولای System 32"
          >
            <Download size={16} />
            <span>خروجی CNC دیواره (DXF با شیار فیبر و لولا)</span>
          </button>
        </div>

        {/* ۷. ثبت در سبد سفارشات پروژه */}
        <div style={{ ...sectionBoxStyle, background: 'rgba(14, 165, 233, 0.08)', borderColor: 'var(--t-accent)' }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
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
  width: 330,
  minWidth: 330,
  height: '100%',
  background: 'var(--t-bg-deep)',
  color: 'var(--t-text)',
  display: 'flex',
  flexDirection: 'column',
  borderLeft: '1px solid var(--t-border)',
  direction: 'rtl',
  fontFamily: 'inherit',
  userSelect: 'none',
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
  border: '1px solid var(--t-border)',
  borderRadius: 8,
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
  width: 62,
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

const choiceBtn = {
  flex: 1,
  padding: '8px 4px',
  borderRadius: 6,
  border: '1px solid var(--t-border-strong)',
  cursor: 'pointer',
  textAlign: 'center',
  fontSize: 12,
  transition: 'all 0.15s ease',
};

const cutlistRowStyle = {
  display: 'flex',
  justifyContent: 'space-between',
  padding: '5px 8px',
  borderRadius: 4,
  background: 'var(--t-border)',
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
