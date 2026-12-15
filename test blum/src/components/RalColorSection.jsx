import React, { useMemo, useState } from 'react';
import { Palette, Search, X, Check, ChevronDown, ChevronUp } from 'lucide-react';
import {
  ALL_STANDARD_COLORS,
  COLOR_SYSTEMS,
  FAMILY_DOT_HEX,
  RAL_FAMILIES,
  filterStandardColors,
  findStandardColor,
  getSuggestedCabinetColors,
  isLightHex,
  isValidHex,
  normalizeColorCode,
} from '../utils/ralColors';

export function RalColorSection({
  ralCode = '',
  ralNameFa = '',
  color = '#e2e8f0',
  colorAssignMode = 'UNASSIGNED',
  onSelectRal,
  onCustomColor,
  onClearColor,
  stepLabel = 'کد رنگ (RAL / NCS / NOVA)',
  defaultOpen = false,
}) {
  const [systemTab, setSystemTab] = useState('ALL');
  const [family, setFamily] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [customCodeInput, setCustomCodeInput] = useState('');
  const [customHexInput, setCustomHexInput] = useState(isValidHex(color) ? color : '#D7D7D7');
  const [isExpanded, setIsExpanded] = useState(defaultOpen);
  const [hoveredEntry, setHoveredEntry] = useState(null);

  const suggestedColors = useMemo(() => getSuggestedCabinetColors(), []);
  const filteredColors = useMemo(
    () =>
      filterStandardColors({
        system: systemTab,
        family: searchQuery.trim() ? 'ALL' : family,
        query: searchQuery,
      }),
    [systemTab, family, searchQuery],
  );

  const matchedEntry = useMemo(
    () => (ralCode ? findStandardColor(ralCode) : undefined),
    [ralCode],
  );
  const hasAssignedCode =
    colorAssignMode !== 'UNASSIGNED' && Boolean(String(ralCode || '').trim());
  const displayHex = isValidHex(color) ? color : matchedEntry?.hex || '#D7D7D7';
  const previewEntry = hoveredEntry ?? matchedEntry ?? null;

  const handleSelectTile = (entry) => {
    if (typeof onSelectRal === 'function') {
      onSelectRal(entry);
    }
    setHoveredEntry(null);
    setIsExpanded(false);
  };

  const handleApplyCustom = (e) => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    const trimmed = customCodeInput.trim();
    if (!trimmed) return;
    const matched = findStandardColor(trimmed);
    if (matched && typeof onSelectRal === 'function') {
      onSelectRal(matched);
      setCustomCodeInput('');
      setIsExpanded(false);
      return;
    }
    if (typeof onCustomColor === 'function') {
      onCustomColor(
        normalizeColorCode(trimmed),
        isValidHex(customHexInput) ? customHexInput : displayHex,
      );
      setCustomCodeInput('');
      setIsExpanded(false);
    }
  };

  return (
    <div style={containerStyle} dir="rtl">
      {/* ردیف ۱: هدر فشرده و وضعیت انتخاب */}
      <div style={headerRowStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flexWrap: 'wrap' }}>
          <Palette size={13} color="var(--t-accent-light)" />
          <span style={titleStyle}>{stepLabel}</span>
          {hasAssignedCode ? (
            <span style={assignedPillStyle}>
              <span style={{ ...miniDotStyle, background: displayHex }} />
              <span style={ralCodeBadgeStyle}>
                <bdi dir="ltr">{ralCode}</bdi>
              </span>
              <span style={assignedNameStyle}>
                {ralNameFa || matchedEntry?.nameFa || 'سفارشی'}
              </span>
              {typeof onClearColor === 'function' && (
                <button
                  type="button"
                  onClick={onClearColor}
                  title="تغییر / حذف"
                  aria-label="تغییر / حذف"
                  style={inlineClearBtnStyle}
                >
                  تغییر / حذف
                </button>
              )}
            </span>
          ) : (
            <span
              style={deferredPillStyle}
              title="کد رنگ هنوز انتخاب نشده (می‌توانید الان انتخاب کنید یا به مراحل بعد بسپارید)"
            >
              تعیین نشده · بعدی
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setIsExpanded((v) => !v)}
          aria-expanded={isExpanded}
          style={togglePaletteBtnStyle}
        >
          <span>{isExpanded ? 'بستن پالت' : 'پالت کامل'}</span>
          <span style={countBadgeStyle}>{ALL_STANDARD_COLORS.length}</span>
          {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
        </button>
      </div>

      {/* ردیف ۲: پیشنهادهای سریع در حالت بسته */}
      {!isExpanded && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={popularRowStyle}>
            <span style={subLabelStyle}>پیشنهادها:</span>
            {suggestedColors.map((entry) => {
              const isSelected = hasAssignedCode && ralCode === entry.ralCode;
              return (
                <button
                  key={entry.ralCode}
                  type="button"
                  onClick={() =>
                    typeof onSelectRal === 'function' && onSelectRal(entry)
                  }
                  title={`${entry.ralCode} - ${entry.nameFa}`}
                  aria-label={`انتخاب رنگ ${entry.ralCode} ${entry.nameFa}`}
                  style={{
                    ...popularPillStyle,
                    borderColor: isSelected
                      ? 'var(--t-accent-light)'
                      : 'var(--t-border-strong)',
                    background: isSelected
                      ? 'rgba(14, 165, 233, 0.16)'
                      : 'var(--t-bg-row2)',
                  }}
                >
                  <span style={{ ...miniDotStyle, background: entry.hex }} />
                  <span style={{ fontFamily: 'monospace', fontWeight: 700 }}>
                    <bdi dir="ltr">{entry.ralCode}</bdi>
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setIsExpanded(true)}
              style={morePillBtnStyle}
            >
              + سایر کدها (RAL / NCS / Nova)
            </button>
          </div>
          {typeof onClearColor === 'function' && (
            <button type="button" onClick={onClearColor} style={deferBtnStyle}>
              تعیین رنگ در مراحل بعد (بدون کد)
            </button>
          )}
        </div>
      )}

      {/* پالت کامل بازشونده */}
      {isExpanded && (
        <div style={expandedPanelStyle}>
          {/* تب سیستم (همه / RAL / NCS / NOVA) + جستجو */}
          <div style={controlsTopRowStyle}>
            <div
              style={systemSwitchStyle}
              role="tablist"
              aria-label="سیستم کد رنگ"
            >
              <button
                type="button"
                role="tab"
                aria-selected={systemTab === 'ALL'}
                onClick={() => setSystemTab('ALL')}
                style={{
                  ...systemTabBtnStyle,
                  background: systemTab === 'ALL' ? 'var(--t-accent)' : 'transparent',
                  color: systemTab === 'ALL' ? '#fff' : 'var(--t-text-soft2)',
                }}
              >
                همه
              </button>
              {COLOR_SYSTEMS.map((sys) => {
                const active = systemTab === sys.id;
                return (
                  <button
                    key={sys.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSystemTab(sys.id)}
                    style={{
                      ...systemTabBtnStyle,
                      fontFamily: 'monospace',
                      background: active ? 'var(--t-accent)' : 'transparent',
                      color: active ? '#fff' : 'var(--t-text-soft2)',
                    }}
                  >
                    {sys.shortLabel}
                  </button>
                );
              })}
            </div>

            <div style={searchWrapStyle}>
              <Search size={12} color="var(--t-text-mute)" style={{ flexShrink: 0 }} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جستجو: 7035، 0502، F497، کشمیر..."
                aria-label="جستجو در کدهای رنگ RAL و NCS و NOVA"
                style={searchInputStyle}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="پاک کردن جستجوی رنگ"
                  style={clearSearchBtnStyle}
                >
                  <X size={11} />
                </button>
              )}
            </div>
          </div>

          {/* فیلتر خانواده رنگ */}
          <div style={tabsRowStyle} role="tablist" aria-label="فیلتر خانواده رنگ">
            {[
              { id: 'ALL', labelFa: 'همه' },
              { id: 'POPULAR', labelFa: 'پرکاربرد' },
              ...RAL_FAMILIES,
            ].map((f) => {
              const isActive = family === f.id && !searchQuery.trim();
              const dotColor = FAMILY_DOT_HEX[f.id];
              return (
                <button
                  key={f.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setFamily(f.id)}
                  style={{
                    ...familyTabStyle,
                    background: isActive ? 'var(--t-accent)' : 'var(--t-bg-row2)',
                    borderColor: isActive
                      ? 'var(--t-accent-light)'
                      : 'var(--t-border-strong)',
                    color: isActive ? '#fff' : 'var(--t-text-soft2)',
                    fontWeight: isActive ? 700 : 500,
                  }}
                >
                  {dotColor && (
                    <span style={{ ...familyDotStyle, background: dotColor }} />
                  )}
                  <span>{f.labelFa}</span>
                </button>
              );
            })}
          </div>

          {/* شبکه کاشی‌های رنگی فشرده */}
          {filteredColors.length === 0 ? (
            <div style={noResultStyle}>
              رنگی با این مشخصات پیدا نشد. می‌توانید کد دلخواه را در کادر پایین ثبت کنید.
            </div>
          ) : (
            <div style={{ maxHeight: 168, overflowY: 'auto', paddingInlineEnd: 2 }}>
              <div style={swatchGridStyle}>
                {filteredColors.map((entry) => {
                  const isSelected = hasAssignedCode && ralCode === entry.ralCode;
                  const lightTile = isLightHex(entry.hex);
                  return (
                    <button
                      key={entry.ralCode}
                      type="button"
                      onMouseEnter={() => setHoveredEntry(entry)}
                      onFocus={() => setHoveredEntry(entry)}
                      onClick={() => handleSelectTile(entry)}
                      title={`${entry.ralCode} · ${entry.nameFa} (${entry.nameEn})`}
                      aria-label={`انتخاب رنگ ${entry.ralCode} ${entry.nameFa}`}
                      style={{
                        ...swatchTileStyle,
                        borderColor: isSelected
                          ? 'var(--t-accent-light)'
                          : 'var(--t-border-strong)',
                        background: isSelected
                          ? 'rgba(14, 165, 233, 0.16)'
                          : 'var(--t-bg-row2)',
                      }}
                    >
                      <span style={{ ...swatchColorBlockStyle, background: entry.hex }}>
                        {isSelected && (
                          <Check size={12} color={lightTile ? '#0f172a' : '#fff'} />
                        )}
                      </span>
                      <span style={swatchCodeTextStyle}>
                        <bdi dir="ltr">
                          {systemTab === 'ALL' ? entry.ralCode : entry.number}
                        </bdi>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* نوار پیش‌نمایش زنده زیر شبکه */}
          <div style={previewBarStyle}>
            {previewEntry ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flex: 1 }}>
                <span style={{ ...miniDotStyle, background: previewEntry.hex, borderRadius: 3 }} />
                <span style={{ fontFamily: 'monospace', fontWeight: 800, color: 'var(--t-text)' }}>
                  <bdi dir="ltr">{previewEntry.ralCode}</bdi>
                </span>
                <span style={{ color: 'var(--t-text-soft)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {previewEntry.nameFa}
                </span>
              </div>
            ) : (
              <span style={{ color: 'var(--t-text-mute)' }}>
                روی هر رنگ بروید یا کلیک کنید ({filteredColors.length} کد)
              </span>
            )}
            <span style={hexTagStyle}>
              <bdi dir="ltr">{previewEntry?.hex || `${filteredColors.length}`}</bdi>
            </span>
          </div>

          {/* کد سفارشی کارگاهی + تعیین در مراحل بعد */}
          <form onSubmit={handleApplyCustom} style={customRowStyle}>
            <input
              type="color"
              value={customHexInput}
              onChange={(e) => setCustomHexInput(e.target.value)}
              aria-label="انتخاب رنگ پیش‌نمایش برای کد سفارشی"
              style={colorPickerInputStyle}
            />
            <input
              type="text"
              value={customCodeInput}
              onChange={(e) => setCustomCodeInput(e.target.value)}
              placeholder="کد دلخواه (RAL / NCS / NOVA / کارگاهی)"
              aria-label="کد رنگ سفارشی یا کارگاهی"
              style={customTextInputStyle}
              dir="ltr"
            />
            <button type="submit" style={customSubmitBtnStyle}>
              ثبت کد
            </button>
          </form>

          {typeof onClearColor === 'function' && (
            <button type="button" onClick={onClearColor} style={deferBtnStyle}>
              تعیین رنگ در مراحل بعد (بدون کد)
            </button>
          )}
        </div>
      )}
    </div>
  );
}

const containerStyle = {
  background: 'var(--t-bg-panel)',
  border: '1px solid var(--t-border)',
  borderRadius: 8,
  padding: 9,
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  flexShrink: 0,
};

const headerRowStyle = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: 6,
  flexWrap: 'wrap',
};

const titleStyle = {
  fontSize: 11.5,
  fontWeight: 800,
  color: 'var(--t-text)',
};

const assignedPillStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  padding: '2px 6px',
  borderRadius: 999,
  background: 'rgba(14, 165, 233, 0.1)',
  border: '1px solid var(--t-accent)',
};

const ralCodeBadgeStyle = {
  color: 'var(--t-text)',
  fontSize: 10.5,
  fontWeight: 800,
  fontFamily: 'monospace',
};

const assignedNameStyle = {
  fontSize: 10,
  color: 'var(--t-text-soft)',
  maxWidth: 96,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
};

const inlineClearBtnStyle = {
  padding: '1px 5px',
  borderRadius: 4,
  border: '1px solid rgba(239, 68, 68, 0.45)',
  background: 'rgba(239, 68, 68, 0.12)',
  color: 'var(--t-danger-light)',
  fontSize: 9.5,
  fontWeight: 700,
  cursor: 'pointer',
};

const deferredPillStyle = {
  fontSize: 10,
  color: 'var(--t-warning-light)',
  background: 'rgba(245, 158, 11, 0.1)',
  border: '1px dashed rgba(245, 158, 11, 0.45)',
  borderRadius: 999,
  padding: '1px 7px',
  fontWeight: 600,
};

const togglePaletteBtnStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '3px 7px',
  borderRadius: 6,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-row2)',
  color: 'var(--t-text)',
  fontSize: 10.5,
  fontWeight: 700,
  cursor: 'pointer',
  flexShrink: 0,
};

const countBadgeStyle = {
  fontSize: 9.5,
  fontFamily: 'monospace',
  padding: '0 4px',
  borderRadius: 4,
  background: 'var(--t-border)',
  color: 'var(--t-text-mute)',
};

const subLabelStyle = {
  fontSize: 10,
  fontWeight: 700,
  color: 'var(--t-text-mute)',
};

const popularRowStyle = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 4,
};

const popularPillStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '2px 6px',
  borderRadius: 999,
  border: '1px solid var(--t-border-strong)',
  color: 'var(--t-text-soft)',
  fontSize: 10,
  cursor: 'pointer',
};

const morePillBtnStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  padding: '2px 7px',
  borderRadius: 999,
  border: '1px dashed var(--t-accent)',
  background: 'rgba(14, 165, 233, 0.08)',
  color: 'var(--t-accent-light)',
  fontSize: 10,
  fontWeight: 700,
  cursor: 'pointer',
};

const miniDotStyle = {
  width: 11,
  height: 11,
  borderRadius: '50%',
  border: '1px solid rgba(255,255,255,0.28)',
  flexShrink: 0,
};

const expandedPanelStyle = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  padding: 7,
  borderRadius: 7,
  border: '1px solid var(--t-border)',
  background: 'var(--t-bg-row)',
};

const controlsTopRowStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  flexWrap: 'wrap',
};

const systemSwitchStyle = {
  display: 'inline-flex',
  padding: 2,
  borderRadius: 6,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-panel)',
  gap: 2,
};

const systemTabBtnStyle = {
  border: 'none',
  borderRadius: 4,
  padding: '3px 7px',
  fontSize: 10,
  fontWeight: 700,
  cursor: 'pointer',
};

const tabsRowStyle = {
  display: 'flex',
  gap: 4,
  flexWrap: 'wrap',
};

const familyTabStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '2px 6px',
  borderRadius: 5,
  border: '1px solid var(--t-border-strong)',
  fontSize: 9.5,
  cursor: 'pointer',
};

const familyDotStyle = {
  width: 7,
  height: 7,
  borderRadius: '50%',
  border: '1px solid rgba(255,255,255,0.28)',
};

const searchWrapStyle = {
  flex: 1,
  minWidth: 130,
  display: 'flex',
  alignItems: 'center',
  gap: 5,
  padding: '4px 7px',
  borderRadius: 6,
  background: 'var(--t-bg-panel)',
  border: '1px solid var(--t-border-strong)',
};

const searchInputStyle = {
  flex: 1,
  border: 'none',
  background: 'transparent',
  color: 'var(--t-text)',
  fontSize: 10.5,
  outline: 'none',
  minWidth: 0,
};

const clearSearchBtnStyle = {
  border: 'none',
  background: 'transparent',
  color: 'var(--t-text-mute)',
  cursor: 'pointer',
  display: 'inline-flex',
  padding: 2,
};

const noResultStyle = {
  padding: 8,
  fontSize: 10.5,
  color: 'var(--t-text-mute)',
  textAlign: 'center',
  background: 'var(--t-bg-panel)',
  borderRadius: 6,
};

const swatchGridStyle = {
  display: 'grid',
  gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
  gridAutoRows: 'max-content',
  alignContent: 'start',
  gap: 4,
};

const swatchTileStyle = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'stretch',
  padding: 3,
  borderRadius: 6,
  border: '1px solid var(--t-border-strong)',
  cursor: 'pointer',
};

const swatchColorBlockStyle = {
  width: '100%',
  height: 22,
  borderRadius: 4,
  border: '1px solid rgba(255,255,255,0.22)',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
};

const swatchCodeTextStyle = {
  marginTop: 3,
  fontSize: 9,
  fontWeight: 700,
  color: 'var(--t-text)',
  fontFamily: 'monospace',
  textAlign: 'center',
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
};

const previewBarStyle = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 6,
  padding: '4px 7px',
  borderRadius: 5,
  border: '1px solid var(--t-border)',
  background: 'var(--t-bg-panel)',
  fontSize: 10,
};

const hexTagStyle = {
  fontSize: 9.5,
  color: 'var(--t-text-mute)',
  fontFamily: 'monospace',
  flexShrink: 0,
};

const customRowStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: 5,
};

const colorPickerInputStyle = {
  width: 26,
  height: 26,
  border: 'none',
  borderRadius: 4,
  cursor: 'pointer',
  background: 'transparent',
  padding: 0,
  flexShrink: 0,
};

const customTextInputStyle = {
  flex: 1,
  minWidth: 0,
  padding: '4px 6px',
  borderRadius: 6,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-panel)',
  color: 'var(--t-text)',
  fontSize: 10.5,
  outline: 'none',
};

const customSubmitBtnStyle = {
  padding: '4px 8px',
  borderRadius: 6,
  border: '1px solid var(--t-accent)',
  background: 'var(--t-accent-deep)',
  color: '#fff',
  fontSize: 10.5,
  fontWeight: 700,
  cursor: 'pointer',
  flexShrink: 0,
};

const deferBtnStyle = {
  width: '100%',
  padding: '4px 8px',
  borderRadius: 6,
  border: '1px dashed var(--t-border-strong)',
  background: 'var(--t-bg-row)',
  color: 'var(--t-text-soft2)',
  fontSize: 10,
  fontWeight: 600,
  cursor: 'pointer',
};
