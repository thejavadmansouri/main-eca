import React, { useEffect, useRef, useState } from 'react';
import { Palette, Check } from 'lucide-react';
import { useDoorStore } from '../store/useDoorStore';
import { THEMES, ACCENT_OPTIONS } from '../utils/theme';

/**
 * انتخابگر ظاهر (Theme Bar) — پاپ‌اوری از نوار بالا:
 *   ردیف ۱: چهار پالت آماده (شب کاری، آبی صنعتی، سبز کارگاه، روشن اداری)
 *   ردیف ۲: رنگ تأکید اختیاری (آبی/سبز/بنفش/نارنجی/قرمز/فیروزه‌ای)
 * انتخاب‌ها در استور ذخیره می‌شوند و بعد از رفرش هم می‌مانند.
 */
export function ThemeBar() {
  const { theme, setTheme } = useDoorStore();
  const [open, setOpen] = useState(false);
  const popRef = useRef(null);

  // بستن با کلیک بیرون
  useEffect(() => {
    if (!open) return;
    const handler = (e) => {
      if (popRef.current && !popRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  return (
    <div style={{ position: 'relative' }} ref={popRef}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        style={triggerBtn}
        title="انتخاب ظاهر — پالت رنگ و حالت روشن/تاریک"
        data-tooltip="انتخاب ظاهر — پالت رنگ و حالت روشن/تاریک"
      >
        <Palette size={15} />
        <span>ظاهر</span>
      </button>

      {open && (
        <div style={popover}>
          {/* پالت‌ها */}
          <div style={sectionLabel}>پالت رنگی</div>
          <div style={paletteGrid}>
            {Object.values(THEMES).map((t) => {
              const active = theme.paletteId === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => setTheme({ paletteId: t.id })}
                  style={{
                    ...paletteCard,
                    borderColor: active ? 'var(--t-accent-light)' : 'var(--t-border)',
                  }}
                >
                  <div style={swatchRow}>
                    {t.swatch.map((c, i) => (
                      <span key={i} style={{ ...swatch, background: c }} />
                    ))}
                  </div>
                  <div style={paletteLabel}>
                    {active && <Check size={11} color="var(--t-accent-light)" />}
                    {t.label}
                  </div>
                </button>
              );
            })}
          </div>

          {/* رنگ تأکید */}
          <div style={{ ...sectionLabel, marginTop: 12 }}>رنگ تأکید (اختیاری)</div>
          <div style={accentRow}>
            {ACCENT_OPTIONS.map((a) => {
              const active = (theme.accentId || null) === a.id;
              return (
                <button
                  key={a.id || 'default'}
                  onClick={() => setTheme({ accentId: a.id })}
                  style={{
                    ...accentBtn,
                    borderColor: active ? 'var(--t-accent-light)' : 'var(--t-border)',
                  }}
                  title={a.label}
                >
                  <span
                    style={{
                      ...accentDot,
                      background: a.id ? a.swatch : 'linear-gradient(135deg, var(--t-accent), var(--t-accent-light))',
                    }}
                  />
                  {active && <Check size={10} color="var(--t-accent-light)" />}
                </button>
              );
            })}
          </div>

          <div style={hint}>تغییرات لحظه‌ای اعمال و ذخیره می‌شوند — فاکتور چاپی همیشه روی کاغذ سفید می‌ماند.</div>
        </div>
      )}
    </div>
  );
}

/* ── استایل‌ها ── */
const triggerBtn = {
  display: 'flex', alignItems: 'center', gap: 6,
  background: 'var(--t-bg-panel)', color: 'var(--t-text-soft2)',
  border: '1px solid var(--t-border)', padding: '6px 12px',
  borderRadius: 6, fontSize: 12, fontWeight: 600, cursor: 'pointer',
};
const popover = {
  position: 'absolute', top: 'calc(100% + 8px)', left: 0, zIndex: 2000,
  width: 300, background: 'var(--t-bg-modal)', border: '1px solid var(--t-border-strong)',
  borderRadius: 12, padding: 14, boxShadow: '0 16px 50px rgba(0,0,0,0.45)',
};
const sectionLabel = { fontSize: 11, color: 'var(--t-text-faint)', marginBottom: 8, fontWeight: 700 };
const paletteGrid = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 };
const paletteCard = {
  background: 'var(--t-bg-panel)', border: '1px solid var(--t-border)',
  borderRadius: 9, padding: '8px 10px', cursor: 'pointer',
};
const swatchRow = { display: 'flex', gap: 3, marginBottom: 6 };
const swatch = { width: 16, height: 16, borderRadius: 4, border: '1px solid rgba(255,255,255,0.08)' };
const paletteLabel = {
  fontSize: 11, color: 'var(--t-text-soft2)', display: 'flex',
  alignItems: 'center', gap: 4, fontWeight: 600,
};
const accentRow = { display: 'flex', gap: 6, flexWrap: 'wrap' };
const accentBtn = {
  display: 'flex', alignItems: 'center', gap: 3,
  background: 'var(--t-bg-panel)', border: '1px solid var(--t-border)',
  borderRadius: 999, padding: '4px 8px', cursor: 'pointer',
};
const accentDot = { width: 14, height: 14, borderRadius: 999 };
const hint = { fontSize: 10, color: 'var(--t-text-faint)', marginTop: 12, lineHeight: 1.7 };

export default ThemeBar;
