import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search, ZoomIn, X, CheckCircle2, Sparkles } from 'lucide-react';
import {
  PLUS_CHOOB_DOORS,
  filterPlusChoobDoors,
  getPlusChoobDoorByCode,
  resolvePlusChoobImageUrl,
} from '../utils/plusChoobCatalog';

const SERIES_TABS = [
  { id: 'ALL', labelFa: 'همه (۳۴)' },
  { id: 'DN', labelFa: 'DN (۱۱)' },
  { id: 'DC', labelFa: 'DC (۱۳)' },
  { id: 'DE', labelFa: 'DE (۱)' },
  { id: 'DL', labelFa: 'DL (۹)' },
];

export function PlusChoobDoorPicker({
  doorModelCode = '',
  onSelectDoor,
  onClearDoor,
  compact = false,
  stepLabel = '۱. انتخاب طرح درب پلاس چوب (۳۴ مدل CNC)',
}) {
  const [activeSeries, setActiveSeries] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [zoomedDoor, setZoomedDoor] = useState(null);

  const selectedDoor = useMemo(
    () => (doorModelCode ? getPlusChoobDoorByCode(doorModelCode) || null : null),
    [doorModelCode],
  );

  const filteredDoors = useMemo(
    () => filterPlusChoobDoors({ series: activeSeries, query: searchQuery }),
    [activeSeries, searchQuery],
  );

  const handleSelect = (door) => {
    if (typeof onSelectDoor === 'function') {
      onSelectDoor(door);
    }
  };

  const modalContent =
    zoomedDoor && typeof document !== 'undefined'
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`پیش‌نمایش کامل درب ${zoomedDoor.code}`}
            onClick={() => setZoomedDoor(null)}
            style={modalOverlayStyle}
            dir="rtl"
          >
            <div onClick={(e) => e.stopPropagation()} style={modalCardStyle}>
              <div style={modalHeaderStyle}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={codeBadgeStyle}>
                    <bdi dir="ltr">{zoomedDoor.code}</bdi>
                  </span>
                  <span style={cncBadgeStyle}>درب CNC</span>
                  <strong style={{ fontSize: 14, color: 'var(--t-text)' }}>{zoomedDoor.titleFa}</strong>
                </div>
                <button
                  type="button"
                  onClick={() => setZoomedDoor(null)}
                  aria-label="بستن پیش‌نمایش عکس"
                  style={modalCloseBtnStyle}
                >
                  <X size={16} />
                </button>
              </div>

              <div style={modalBodyGridStyle}>
                <div style={modalImageBoxStyle}>
                  <img
                    src={resolvePlusChoobImageUrl(zoomedDoor)}
                    alt={`عکس کامل درب پلاس چوب ${zoomedDoor.code} - ${zoomedDoor.titleFa}`}
                    style={modalImageStyle}
                  />
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={metaBoxStyle}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--t-accent-light)', marginBottom: 4 }}>
                      {zoomedDoor.cncBadgeFa}
                    </div>
                    <p style={{ margin: 0, fontSize: 12, color: 'var(--t-text-soft2)', lineHeight: 1.7 }}>
                      {zoomedDoor.descriptionFa}
                    </p>
                  </div>

                  <div style={metaBoxStyle}>
                    <div style={metaRowStyle}>
                      <span>شواهد CNC:</span>
                      <strong style={{ color: 'var(--t-text)' }}>{zoomedDoor.cncEvidenceFa}</strong>
                    </div>
                    <div style={metaRowStyle}>
                      <span>ضخامت قابل اجرا:</span>
                      <strong style={{ color: 'var(--t-text)' }}>
                        <bdi dir="ltr">{zoomedDoor.thicknessLabelFa}</bdi>
                      </strong>
                    </div>
                    <div style={metaRowStyle}>
                      <span>پوشش و رنگ:</span>
                      <strong style={{ color: 'var(--t-text)' }}>{zoomedDoor.finishLabelFa}</strong>
                    </div>
                    <div style={metaRowStyle}>
                      <span>سری کاتالوگ:</span>
                      <strong style={{ color: 'var(--t-text)' }}>{zoomedDoor.seriesLabelFa}</strong>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
                    <button
                      type="button"
                      onClick={() => {
                        handleSelect(zoomedDoor);
                        setZoomedDoor(null);
                      }}
                      style={modalSelectBtnStyle}
                    >
                      <CheckCircle2 size={15} />
                      <span>
                        انتخاب <bdi dir="ltr">{zoomedDoor.code}</bdi>
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setZoomedDoor(null)}
                      style={modalSecondaryBtnStyle}
                    >
                      بستن
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <div style={containerStyle} dir="rtl">
      <div style={headerRowStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Sparkles size={14} color="var(--t-accent-light)" />
          <span style={titleStyle}>{stepLabel}</span>
        </div>
        <span style={countPillStyle}>{PLUS_CHOOB_DOORS.length} مدل</span>
      </div>

      {/* بنر وضعیت انتخاب فعال یا حالت بدون انتخاب */}
      {selectedDoor ? (
        <div style={activeBannerStyle}>
          <button
            type="button"
            onClick={() => setZoomedDoor(selectedDoor)}
            title="بزرگ‌نمایی عکس درب"
            aria-label={`بزرگ‌نمایی عکس ${selectedDoor.code}`}
            style={activeThumbBtnStyle}
          >
            <img
              src={resolvePlusChoobImageUrl(selectedDoor)}
              alt={`درب پلاس چوب ${selectedDoor.code}`}
              style={thumbImgStyle}
            />
          </button>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap', marginBottom: 4 }}>
              <span style={codeBadgeStyle}>
                <bdi dir="ltr">{selectedDoor.code}</bdi>
              </span>
              <span style={cncBadgeStyle}>درب CNC</span>
            </div>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--t-text)', lineHeight: 1.4 }}>
              {selectedDoor.titleFa}
            </div>
            <div style={{ fontSize: 10.5, color: 'var(--t-text-mute)', marginTop: 3 }}>
              ورق <bdi dir="ltr">{selectedDoor.thicknessLabelFa}</bdi> • {selectedDoor.finishLabelFa}
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setZoomedDoor(selectedDoor)}
                style={miniActionBtnStyle}
              >
                <ZoomIn size={12} />
                <span>نمایش عکس کامل</span>
              </button>
              {typeof onClearDoor === 'function' && (
                <button
                  type="button"
                  onClick={onClearDoor}
                  style={miniClearBtnStyle}
                >
                  تغییر / حذف
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div style={emptyHintStyle}>
          مدل پلاس چوب انتخاب نشده — از کارت‌های زیر طرح CNC مورد نظر را انتخاب کنید یا با تنظیمات دستی ادامه دهید.
        </div>
      )}

      {/* فیلتر سری‌ها */}
      <div style={tabsRowStyle} role="tablist" aria-label="فیلتر سری درب‌های پلاس چوب">
        {SERIES_TABS.map((tab) => {
          const isActive = activeSeries === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveSeries(tab.id)}
              style={{
                ...tabBtnStyle,
                background: isActive ? 'var(--t-accent)' : 'var(--t-bg-row2)',
                borderColor: isActive ? 'var(--t-accent-light)' : 'var(--t-border-strong)',
                color: isActive ? '#fff' : 'var(--t-text-soft2)',
                fontWeight: isActive ? 700 : 500,
              }}
            >
              {tab.labelFa}
            </button>
          );
        })}
      </div>

      {/* جستجوی فوری کد یا نام */}
      <div style={searchWrapStyle}>
        <Search size={13} color="var(--t-text-mute)" style={{ flexShrink: 0 }} />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="جستجو کد یا مدل (مثلاً 2030، شیکر، فلوت)..."
          aria-label="جستجو در مدل‌های درب پلاس چوب"
          style={searchInputStyle}
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label="پاک کردن جستجو"
            style={clearSearchBtnStyle}
          >
            <X size={12} />
          </button>
        )}
      </div>

      {/* گرید کارت‌های ۳۴ درب */}
      {filteredDoors.length === 0 ? (
        <div style={noResultStyle}>
          مدلی با این جستجو پیدا نشد. عبارت دیگری وارد کنید یا فیلتر سری را روی «همه» بگذارید.
        </div>
      ) : (
        <div
          style={{
            height: compact ? 230 : 320,
            overflowY: 'auto',
            flexShrink: 0,
            paddingInlineEnd: 2,
          }}
        >
          <div style={gridStyle}>
            {filteredDoors.map((door) => {
              const isSelected = selectedDoor?.code === door.code;
              return (
                <div
                  key={door.id}
                  style={{
                    ...cardStyle,
                    borderColor: isSelected ? 'var(--t-accent-light)' : 'var(--t-border-strong)',
                    background: isSelected ? 'rgba(14, 165, 233, 0.14)' : 'var(--t-bg-row2)',
                  }}
                >
                  <div style={thumbWrapStyle}>
                    <img
                      src={resolvePlusChoobImageUrl(door)}
                      alt={`${door.code} - ${door.titleFa}`}
                      loading="lazy"
                      style={thumbImgStyle}
                    />
                    <span style={cardCodeOverlayStyle}>
                      <bdi dir="ltr">{door.code}</bdi>
                    </span>
                    <span style={cardCncOverlayStyle}>درب CNC</span>
                    <button
                      type="button"
                      onClick={() => setZoomedDoor(door)}
                      title={`بزرگ‌نمایی ${door.code}`}
                      aria-label={`بزرگ‌نمایی عکس ${door.code}`}
                      style={zoomIconBtnStyle}
                    >
                      <ZoomIn size={12} />
                    </button>
                  </div>

                  <div style={{ padding: '6px 7px', display: 'flex', flexDirection: 'column', gap: 4, flex: 1 }}>
                    <div style={cardTitleStyle} title={door.titleFa}>
                      {door.titleFa}
                    </div>
                    <div style={cardMetaStyle}>
                      <bdi dir="ltr">{door.thicknessLabelFa}</bdi>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSelect(door)}
                      aria-label={`انتخاب طرح ${door.code} - ${door.titleFa}`}
                      style={{
                        ...selectCardBtnStyle,
                        background: isSelected ? 'var(--t-success)' : 'var(--t-accent)',
                      }}
                    >
                      {isSelected ? (
                        <>
                          <CheckCircle2 size={12} />
                          <span>
                            انتخاب‌شده (<bdi dir="ltr">{door.code}</bdi>)
                          </span>
                        </>
                      ) : (
                        <span>
                          انتخاب <bdi dir="ltr">{door.code}</bdi>
                        </span>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {modalContent}
    </div>
  );
}

const containerStyle = {
  background: 'var(--t-bg-panel)',
  border: '1px solid var(--t-border)',
  borderRadius: 8,
  padding: 12,
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  flexShrink: 0,
};

const headerRowStyle = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: 6,
};

const titleStyle = {
  fontSize: 12.5,
  fontWeight: 700,
  color: 'var(--t-text)',
};

const countPillStyle = {
  fontSize: 10.5,
  fontWeight: 700,
  background: 'var(--t-border)',
  color: 'var(--t-accent-light)',
  padding: '2px 7px',
  borderRadius: 999,
};

const activeBannerStyle = {
  display: 'flex',
  gap: 9,
  alignItems: 'flex-start',
  padding: 8,
  borderRadius: 8,
  background: 'rgba(14, 165, 233, 0.1)',
  border: '1px solid var(--t-accent)',
};

const activeThumbBtnStyle = {
  width: 54,
  aspectRatio: '4 / 5',
  borderRadius: 6,
  overflow: 'hidden',
  background: '#0b1220',
  border: '1px solid var(--t-border-strong)',
  padding: 2,
  cursor: 'pointer',
  flexShrink: 0,
};

const emptyHintStyle = {
  fontSize: 11,
  lineHeight: 1.55,
  color: 'var(--t-text-mute)',
  background: 'var(--t-bg-row)',
  border: '1px dashed var(--t-border-strong)',
  borderRadius: 6,
  padding: '7px 9px',
};

const codeBadgeStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  padding: '2px 6px',
  borderRadius: 5,
  background: '#0f172a',
  border: '1px solid rgba(56, 189, 248, 0.45)',
  color: '#f8fafc',
  fontSize: 11,
  fontWeight: 800,
  fontFamily: 'monospace',
};

const cncBadgeStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  padding: '2px 6px',
  borderRadius: 5,
  background: 'rgba(22, 163, 74, 0.2)',
  border: '1px solid rgba(74, 222, 128, 0.4)',
  color: '#4ade80',
  fontSize: 10,
  fontWeight: 700,
};

const miniActionBtnStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '3px 7px',
  borderRadius: 5,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-row2)',
  color: 'var(--t-text-soft2)',
  fontSize: 10.5,
  cursor: 'pointer',
};

const miniClearBtnStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  padding: '3px 7px',
  borderRadius: 5,
  border: '1px solid rgba(239, 68, 68, 0.45)',
  background: 'rgba(239, 68, 68, 0.12)',
  color: 'var(--t-danger-light)',
  fontSize: 10.5,
  fontWeight: 600,
  cursor: 'pointer',
};

const tabsRowStyle = {
  display: 'flex',
  gap: 4,
  flexWrap: 'wrap',
};

const tabBtnStyle = {
  padding: '4px 7px',
  borderRadius: 6,
  border: '1px solid var(--t-border-strong)',
  fontSize: 10.5,
  cursor: 'pointer',
};

const searchWrapStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  padding: '5px 8px',
  borderRadius: 6,
  background: 'var(--t-bg-row)',
  border: '1px solid var(--t-border-strong)',
};

const searchInputStyle = {
  flex: 1,
  border: 'none',
  background: 'transparent',
  color: 'var(--t-text)',
  fontSize: 11.5,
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
  padding: 12,
  fontSize: 11.5,
  color: 'var(--t-text-mute)',
  textAlign: 'center',
  background: 'var(--t-bg-row)',
  borderRadius: 6,
};

const gridStyle = {
  display: 'grid',
  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
  gridAutoRows: 'max-content',
  alignContent: 'start',
  gap: 8,
};

const cardStyle = {
  display: 'flex',
  flexDirection: 'column',
  flexShrink: 0,
  borderRadius: 8,
  border: '1px solid var(--t-border-strong)',
  overflow: 'hidden',
  transition: 'border-color 0.15s ease',
};

const thumbWrapStyle = {
  position: 'relative',
  width: '100%',
  aspectRatio: '4 / 5',
  minHeight: 88,
  flexShrink: 0,
  background: '#0b1220',
  padding: 4,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
};

const thumbImgStyle = {
  width: '100%',
  height: '100%',
  objectFit: 'contain',
  display: 'block',
};

const cardCodeOverlayStyle = {
  position: 'absolute',
  bottom: 4,
  right: 4,
  padding: '1px 5px',
  borderRadius: 4,
  background: 'rgba(15, 23, 42, 0.9)',
  border: '1px solid rgba(56, 189, 248, 0.5)',
  color: '#f8fafc',
  fontSize: 10,
  fontWeight: 800,
  fontFamily: 'monospace',
};

const cardCncOverlayStyle = {
  position: 'absolute',
  top: 4,
  right: 4,
  padding: '1px 5px',
  borderRadius: 4,
  background: 'rgba(22, 163, 74, 0.88)',
  color: '#fff',
  fontSize: 9.5,
  fontWeight: 700,
};

const zoomIconBtnStyle = {
  position: 'absolute',
  top: 4,
  left: 4,
  width: 22,
  height: 22,
  borderRadius: 5,
  border: '1px solid rgba(255,255,255,0.2)',
  background: 'rgba(15, 23, 42, 0.8)',
  color: '#e2e8f0',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
};

const cardTitleStyle = {
  fontSize: 10.5,
  fontWeight: 600,
  color: 'var(--t-text)',
  lineHeight: 1.35,
  display: '-webkit-box',
  WebkitLineClamp: 2,
  WebkitBoxOrient: 'vertical',
  overflow: 'hidden',
  minHeight: 28,
};

const cardMetaStyle = {
  fontSize: 10,
  color: 'var(--t-text-mute)',
  fontFamily: 'monospace',
};

const selectCardBtnStyle = {
  marginTop: 'auto',
  width: '100%',
  padding: '5px 6px',
  borderRadius: 5,
  border: 'none',
  color: '#fff',
  fontSize: 10.5,
  fontWeight: 700,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 4,
};

const modalOverlayStyle = {
  position: 'fixed',
  inset: 0,
  zIndex: 9999,
  background: 'rgba(2, 6, 23, 0.82)',
  backdropFilter: 'blur(4px)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 16,
};

const modalCardStyle = {
  width: '100%',
  maxWidth: 680,
  maxHeight: '90vh',
  overflowY: 'auto',
  background: 'var(--t-bg-panel)',
  border: '1px solid var(--t-border-strong)',
  borderRadius: 12,
  padding: 16,
  color: 'var(--t-text)',
  boxShadow: '0 24px 60px rgba(0,0,0,0.6)',
};

const modalHeaderStyle = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: 10,
  paddingBottom: 10,
  borderBottom: '1px solid var(--t-border)',
  marginBottom: 12,
};

const modalCloseBtnStyle = {
  width: 28,
  height: 28,
  borderRadius: 6,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-row2)',
  color: 'var(--t-text)',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
};

const modalBodyGridStyle = {
  display: 'grid',
  gridTemplateColumns: 'minmax(180px, 240px) 1fr',
  gap: 14,
};

const modalImageBoxStyle = {
  width: '100%',
  aspectRatio: '4 / 5',
  background: '#0b1220',
  borderRadius: 10,
  border: '1px solid var(--t-border-strong)',
  padding: 8,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
};

const modalImageStyle = {
  width: '100%',
  height: '100%',
  objectFit: 'contain',
};

const metaBoxStyle = {
  background: 'var(--t-bg-row)',
  border: '1px solid var(--t-border)',
  borderRadius: 8,
  padding: 10,
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
};

const metaRowStyle = {
  display: 'flex',
  justifyContent: 'space-between',
  gap: 8,
  fontSize: 11.5,
  color: 'var(--t-text-mute)',
  lineHeight: 1.5,
};

const modalSelectBtnStyle = {
  flex: 1,
  padding: '9px 12px',
  borderRadius: 7,
  border: 'none',
  background: 'var(--t-accent)',
  color: '#fff',
  fontSize: 12.5,
  fontWeight: 700,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
};

const modalSecondaryBtnStyle = {
  padding: '9px 14px',
  borderRadius: 7,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-row2)',
  color: 'var(--t-text-soft2)',
  fontSize: 12.5,
  cursor: 'pointer',
};
