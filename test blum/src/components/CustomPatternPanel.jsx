import React, { useMemo, useState } from 'react';
import { X, Trash2, Sparkles, Save, AlertTriangle } from 'lucide-react';
import { useDoorStore } from '../store/useDoorStore';
import { NumericInput } from './NumericInput';
import {
  ELEMENT_LIST, ELEMENT_TYPES, createElement, compileCustomPattern,
  toRegistryPattern, validateCustomPattern, buildStarterCustom,
  DEFAULT_CUSTOM_GLOBALS,
} from '../utils/customPatterns';

/**
 * طرح‌ساز سفارشی درب — کاربر المان‌ها را ترکیب می‌کند:
 *   پیش‌نمایش زنده SVG + افزودن/ویرایش/حذف المان + ذخیره در ریجستری.
 *
 * ابعاد پیش‌نمایش از استور درب (s.width × s.height) گرفته می‌شود تا
 * دقیقاً همان چیزی باشد که در ۳D و DXF تولید می‌شود.
 */
export function CustomPatternPanel({ onClose, onSaved }) {
  const s = useDoorStore();
  const [draft, setDraft] = useState(() => ({
    ...buildStarterCustom(),
    id: `p${Date.now().toString(36)}`,
    name: '',
    elements: [],
  }));
  const [selectedId, setSelectedId] = useState(null);
  const [error, setError] = useState('');

  const W = s.width || 450;
  const H = s.height || 720;

  const compiled = useMemo(() => compileCustomPattern(draft, W, H), [draft, W, H]);

  const update = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const updateEl = (id, patch) =>
    setDraft((d) => ({
      ...d,
      elements: d.elements.map((el) => (el.id === id ? { ...el, ...patch } : el)),
    }));

  const addElement = (type) => {
    const el = createElement(type);
    setDraft((d) => ({ ...d, elements: [...d.elements, el] }));
    setSelectedId(el.id);
  };

  const removeElement = (id) => {
    setDraft((d) => ({ ...d, elements: d.elements.filter((el) => el.id !== id) }));
    if (selectedId === id) setSelectedId(null);
  };

  const moveElement = (id, dir) => {
    setDraft((d) => {
      const idx = d.elements.findIndex((el) => el.id === id);
      const target = idx + dir;
      if (idx < 0 || target < 0 || target >= d.elements.length) return d;
      const next = [...d.elements];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return { ...d, elements: next };
    });
  };

  const save = () => {
    const v = validateCustomPattern(draft);
    if (!v.ok) { setError(v.errors[0]); return; }
    const final = { ...draft, name: draft.name.trim() };
    s.saveCustomPattern(final);
    const registry = toRegistryPattern(final);
    // پارامترهای پیش‌فرض (طرح سفارشی پارامتر ندارد) — ولی برای سازگاری ثبت می‌کنیم
    s.setParam('patternParams', { ...s.patternParams, [registry.id]: {} });
    setError('');
    onSaved?.(registry.id);
  };

  const loadExisting = (custom) => {
    setDraft(JSON.parse(JSON.stringify(custom)));
    setSelectedId(null);
  };

  const selectedEl = draft.elements.find((el) => el.id === selectedId);
  const selectedDef = selectedEl ? ELEMENT_TYPES[selectedEl.type] : null;

  return (
    <div style={overlay} onClick={onClose}>
      <div style={modal} onClick={(e) => e.stopPropagation()}>
        {/* هدر */}
        <div style={header}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={badge}><Sparkles size={18} /></div>
            <div>
              <h3 style={{ margin: 0, fontSize: 16 }}>طرح‌ساز سفارشی درب</h3>
              <span style={{ fontSize: 11, color: 'var(--t-text-faint)' }}>
                المان اضافه کن، با اسلایدر تنظیم کن — پیش‌نمایش زنده روی ابعاد {W}×{H}
              </span>
            </div>
          </div>
          <button onClick={onClose} style={iconBtn}><X size={16} /></button>
        </div>

        <div style={body}>
          {/* ستون چپ: المان‌ها */}
          <div style={elCol}>
            <div style={sectionLabel}>افزودن المان</div>
            <div style={paletteGrid}>
              {ELEMENT_LIST.map((t) => (
                <button key={t.key} onClick={() => addElement(t.key)} style={paletteBtn}>
                  <span style={{ fontSize: 16, lineHeight: 1 }}>{t.icon}</span>
                  <span style={{ fontSize: 10 }}>{t.label}</span>
                </button>
              ))}
            </div>

            <div style={{ ...sectionLabel, marginTop: 12 }}>
              المان‌های طرح ({draft.elements.length})
            </div>
            <div style={elList}>
              {draft.elements.length === 0 && (
                <span style={{ fontSize: 11, color: 'var(--t-text-faint)' }}>
                  هنوز المانی نداری — از بالا اضافه کن
                </span>
              )}
              {draft.elements.map((el) => {
                const def = ELEMENT_TYPES[el.type];
                return (
                  <div
                    key={el.id}
                    onClick={() => setSelectedId(el.id)}
                    style={{
                      ...elRow,
                      borderColor: selectedId === el.id ? 'var(--t-accent-light)' : 'var(--t-border)',
                      background: selectedId === el.id ? 'var(--t-bg-row2)' : 'var(--t-bg-panel)',
                    }}
                  >
                    <span style={{ fontSize: 14, color: 'var(--t-accent-light)' }}>{def.icon}</span>
                    <span style={{ flex: 1, fontSize: 11 }}>{def.label}</span>
                    <button onClick={(e) => { e.stopPropagation(); moveElement(el.id, -1); }} style={miniBtn} title="بالا">↑</button>
                    <button onClick={(e) => { e.stopPropagation(); moveElement(el.id, 1); }} style={miniBtn} title="پایین">↓</button>
                    <button onClick={(e) => { e.stopPropagation(); removeElement(el.id); }} style={miniBtn} title="حذف">
                      <Trash2 size={11} />
                    </button>
                  </div>
                );
              })}
            </div>

            {/* طرح‌های ذخیره‌شده */}
            {s.customPatterns?.length > 0 && (
              <>
                <div style={{ ...sectionLabel, marginTop: 12 }}>طرح‌های ذخیره‌شده</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {s.customPatterns.map((cp) => (
                    <div key={cp.id} style={savedRow}>
                      <button onClick={() => loadExisting(cp)} style={savedLoadBtn}>
                        {cp.name}
                      </button>
                      <button
                        onClick={() => { if (window.confirm(`حذف «${cp.name}»؟`)) s.deleteCustomPattern(cp.id); }}
                        style={miniBtn}
                      ><Trash2 size={11} /></button>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* ستون راست: پیش‌نمایش + تنظیمات */}
          <div style={previewCol}>
            {/* پیش‌نمایش SVG */}
            <div style={svgBox}>
              <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxHeight: 320 }}>
                <rect x={0} y={0} width={W} height={H} fill="var(--t-bg-canvas)" stroke="var(--t-text-faint)" strokeWidth={2} />
                {compiled.ops.map((op, i) => {
                  const toSvg = (x, y) => `${x},${H - y}`;
                  if (op.type === 'line') {
                    return (
                      <line key={i} x1={op.x1} y1={H - op.y1} x2={op.x2} y2={H - op.y2}
                        stroke="var(--t-accent-light)" strokeWidth={Math.max(2, compiled.groove.width)} />
                    );
                  }
                  if (op.type === 'poly') {
                    return (
                      <polyline key={i} points={op.points.map((p) => toSvg(p.x, p.y)).join(' ')}
                        fill="none" stroke="var(--t-accent-light)" strokeWidth={Math.max(2, compiled.groove.width)} />
                    );
                  }
                  if (op.type === 'arc') {
                    const a0 = (op.start * Math.PI) / 180, a1 = (op.end * Math.PI) / 180;
                    const x0 = op.cx + op.r * Math.cos(a0), y0 = op.cy + op.r * Math.sin(a0);
                    const x1 = op.cx + op.r * Math.cos(a1), y1 = op.cy + op.r * Math.sin(a1);
                    return (
                      <path key={i}
                        d={`M ${x0} ${H - y0} A ${op.r} ${op.r} 0 0 0 ${x1} ${H - y1}`}
                        fill="none" stroke="var(--t-accent-light)" strokeWidth={Math.max(2, compiled.groove.width)} />
                    );
                  }
                  if (op.type === 'circle') {
                    return (
                      <circle key={i} cx={op.cx} cy={H - op.cy} r={op.r}
                        fill="none" stroke="var(--t-success-light)" strokeWidth={2} />
                    );
                  }
                  return null;
                })}
              </svg>
              <div style={{ fontSize: 10, color: 'var(--t-text-faint)', textAlign: 'center' }}>
                {compiled.ops.length} عملیات — {compiled.ops.filter((o) => o.type === 'circle').length} سوراخ
              </div>
            </div>

            {/* تنظیمات گلوبال */}
            <div style={globalsRow}>
              <label style={fieldWrap}>
                <span style={fieldLabel}>عرض شیار (mm)</span>
                <NumericInput min={2} max={20} step={1}
                  value={draft.grooveWidth ?? DEFAULT_CUSTOM_GLOBALS.grooveWidth}
                  onChange={(val) => update({ grooveWidth: val })}
                  style={numInput} />
              </label>
              <label style={fieldWrap}>
                <span style={fieldLabel}>عمق شیار (mm)</span>
                <NumericInput min={1} max={15} step={0.5} allowDecimal
                  value={draft.grooveDepth ?? DEFAULT_CUSTOM_GLOBALS.grooveDepth}
                  onChange={(val) => update({ grooveDepth: val })}
                  style={numInput} />
              </label>
              <label style={{ ...fieldWrap, flex: 1 }}>
                <span style={fieldLabel}>نام طرح</span>
                <input type="text" placeholder="مثلاً: قاب لوزی اختصاصی"
                  value={draft.name}
                  onChange={(e) => update({ name: e.target.value })}
                  style={{ ...numInput, fontFamily: 'inherit' }} />
              </label>
            </div>

            {/* پارامترهای المان انتخاب‌شده */}
            {selectedEl && selectedDef && (
              <div style={elParamsBox}>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--t-accent-light)', marginBottom: 8 }}>
                  تنظیم {selectedDef.label}
                </div>
                {selectedDef.fields.map((f) => (
                  <div key={f.key} style={{ marginBottom: 8 }}>
                    <div style={sliderLabelRow}>
                      <span style={{ fontSize: 10.5, color: 'var(--t-text-mute)' }}>{f.label}</span>
                      <strong style={{ fontSize: 11 }}>
                        {f.step >= 1 ? Math.round(selectedEl[f.key] ?? f.min) : (selectedEl[f.key] ?? f.min)}
                      </strong>
                    </div>
                    <input
                      type="range" min={f.min} max={f.max} step={f.step}
                      value={selectedEl[f.key] ?? selectedDef.defaults[f.key] ?? f.min}
                      onChange={(e) => updateEl(selectedEl.id, { [f.key]: +e.target.value })}
                      style={{ width: '100%', accentColor: 'var(--t-accent)' }}
                    />
                  </div>
                ))}
              </div>
            )}

            {error && (
              <div style={{ ...errorBox, display: 'flex', alignItems: 'center', gap: 5 }}>
                <AlertTriangle size={12} style={{ flexShrink: 0 }} />
                <span>{error}</span>
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <button onClick={save} style={saveBtn}>
                <Save size={14} /> ذخیره و انتخاب طرح
              </button>
              <button onClick={() => { setDraft({ ...buildStarterCustom(), id: `p${Date.now().toString(36)}`, name: '', elements: [] }); setError(''); }} style={ghostBtn}>
                شروع از صفر
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── استایل‌ها ── */
const overlay = {
  position: 'fixed', inset: 0, background: 'rgba(2,6,23,0.8)', zIndex: 1200,
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  direction: 'rtl', fontFamily: 'inherit',
};
const modal = {
  width: 'min(1000px, 96vw)', maxHeight: '92vh', background: 'var(--t-bg-modal)',
  border: '1px solid var(--t-border)', borderRadius: 14, display: 'flex',
  flexDirection: 'column', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.55)',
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
const body = { display: 'grid', gridTemplateColumns: '300px 1fr', gap: 14, padding: 16 };
const elCol = { background: 'var(--t-bg-panel)', border: '1px solid var(--t-border)', borderRadius: 10, padding: 12 };
const previewCol = { display: 'flex', flexDirection: 'column', gap: 10 };
const sectionLabel = { fontSize: 11, fontWeight: 700, color: 'var(--t-text-faint)', marginBottom: 8 };
const paletteGrid = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 };
const paletteBtn = {
  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3,
  background: 'var(--t-bg-app)', border: '1px solid var(--t-border-strong)',
  borderRadius: 8, padding: '8px 4px', cursor: 'pointer', color: 'var(--t-text-soft2)',
};
const elList = { display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 200, overflowY: 'auto' };
const elRow = {
  display: 'flex', alignItems: 'center', gap: 5, padding: '5px 7px',
  border: '1px solid var(--t-border)', borderRadius: 7, cursor: 'pointer',
  color: 'var(--t-text-soft2)',
};
const miniBtn = {
  background: 'var(--t-bg-row2)', border: '1px solid var(--t-border)',
  color: 'var(--t-text-mute)', borderRadius: 4, cursor: 'pointer',
  padding: '1px 5px', fontSize: 10, display: 'inline-flex', alignItems: 'center',
};
const savedRow = { display: 'flex', alignItems: 'center', gap: 5 };
const savedLoadBtn = {
  flex: 1, textAlign: 'right', background: 'transparent', border: 'none',
  color: 'var(--t-accent-light)', fontSize: 11, cursor: 'pointer', padding: '3px 2px',
  textDecoration: 'underline', textDecorationStyle: 'dotted',
};
const svgBox = {
  background: 'var(--t-bg-panel)', border: '1px solid var(--t-border)',
  borderRadius: 10, padding: 12, display: 'flex', flexDirection: 'column', gap: 6,
};
const globalsRow = { display: 'flex', gap: 8, alignItems: 'flex-end' };
const fieldWrap = { display: 'flex', flexDirection: 'column', gap: 3 };
const fieldLabel = { fontSize: 10, color: 'var(--t-text-faint)' };
const numInput = {
  background: 'var(--t-bg-app)', border: '1px solid var(--t-border-strong)',
  borderRadius: 6, color: 'var(--t-text-soft)', padding: '6px 8px',
  fontSize: 11.5, outline: 'none',
};
const elParamsBox = {
  background: 'var(--t-bg-panel)', border: '1px solid var(--t-border)',
  borderRadius: 10, padding: 12,
};
const sliderLabelRow = { display: 'flex', justifyContent: 'space-between', alignItems: 'center' };
const errorBox = {
  background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.4)',
  borderRadius: 7, padding: '7px 10px', fontSize: 11.5, color: 'var(--t-danger-light)',
};
const saveBtn = {
  display: 'inline-flex', alignItems: 'center', gap: 6, background: 'var(--t-accent)',
  color: '#fff', border: 'none', borderRadius: 7, padding: '8px 16px',
  fontSize: 12, fontWeight: 700, cursor: 'pointer',
};
const ghostBtn = {
  display: 'inline-flex', alignItems: 'center', gap: 6, background: 'var(--t-bg-row2)',
  color: 'var(--t-text-soft2)', border: '1px solid var(--t-border-strong)',
  borderRadius: 7, padding: '8px 14px', fontSize: 11.5, cursor: 'pointer',
};
const iconBtn = {
  background: 'var(--t-bg-panel)', border: '1px solid var(--t-border-strong)',
  color: 'var(--t-text-soft2)', width: 30, height: 30, borderRadius: 6,
  cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
};

export default CustomPatternPanel;
