import React, { useState } from 'react';
import {
  X, Layers, StretchHorizontal, Wrench, Paintbrush, Factory, Plus, Trash2, RotateCcw, Check,
} from 'lucide-react';
import { useDoorStore } from '../store/useDoorStore';

const SECTIONS = [
  { key: 'materials', label: 'متریال (ورق)', icon: Layers, fields: ['label', 'thickness', 'sheetWidth', 'sheetHeight', 'kerf', 'trim', 'pricePerSqm'] },
  { key: 'bands', label: 'نوار PVC', icon: StretchHorizontal, fields: ['code', 'label', 'thickness', 'pricePerMeter'] },
  { key: 'hardware', label: 'یراق‌آلات', icon: Wrench, fields: ['code', 'label', 'unit', 'price'] },
  { key: 'finishes', label: 'پرداخت/رنگ', icon: Paintbrush, fields: ['label', 'pricePerSqm'] },
  { key: 'stations', label: 'ایستگاه‌های تولید', icon: Factory, fields: ['label', 'note'] },
];

const EMPTY_DRAFT = {
  materials: { id: '', label: '', thickness: 18, sheetWidth: 2440, sheetHeight: 1220, kerf: 4, trim: 10, pricePerSqm: 3500000, defaultAllowRotation: true, active: true },
  bands: { id: '', code: '', label: '', thickness: 1, pricePerMeter: 16000, active: true },
  hardware: { id: '', code: '', label: '', unit: 'عدد', price: 0, active: true },
  finishes: { id: '', label: '', pricePerSqm: 0, routeStations: ['cut', 'banding', 'cnc', 'assembly'], active: true },
  stations: { id: '', label: '', note: '', active: true },
};

/**
 * پنل مدیریت کاتالوگ‌های کارگاه — همه‌چیز قابل ویرایش:
 * متریال‌ها با ابعاد ورق و قیمت، نوارهای PVC با قیمت متر، یراق‌ها با قاعده محاسبه،
 * پرداخت‌ها با زنجیره ایستگاه پیش‌فرض، و ایستگاه‌های تولید.
 */
export function CatalogPanel({ onClose }) {
  const { catalogs, upsertCatalogItem, deleteCatalogItem, resetCatalogSection } = useDoorStore();
  const [section, setSection] = useState('materials');
  const [editing, setEditing] = useState(null); // آیتم در حال ویرایش/افزودن
  const [savedFlash, setSavedFlash] = useState('');

  const currentSection = SECTIONS.find((s) => s.key === section);
  const list = catalogs[section] || [];

  const startAdd = () => setEditing({ ...EMPTY_DRAFT[section] });
  const startEdit = (item) => setEditing({ ...item });
  const save = () => {
    if (!editing) return;
    const item = { ...editing };
    if (!item.id) item.id = `${section.slice(0, 3)}_${Date.now()}`;
    if (!item.label) return;
    upsertCatalogItem(section, item);
    setEditing(null);
    setSavedFlash('ذخیره شد ✓');
    setTimeout(() => setSavedFlash(''), 1500);
  };

  return (
    <div style={overlay} onClick={onClose}>
      <div style={modal} onClick={(e) => e.stopPropagation()}>
        {/* هدر */}
        <div style={header}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={headerBadge}><Layers size={18} /></div>
            <div>
              <h3 style={{ margin: 0, fontSize: 16 }}>کاتالوگ کارگاه</h3>
              <span style={{ fontSize: 11, color: 'var(--t-text-faint)' }}>
                متریال، نوار PVC، یراق، پرداخت و ایستگاه‌های تولید — همه‌چیز قابل ویرایش
              </span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {savedFlash && <span style={{ color: 'var(--t-success-light)', fontSize: 12 }}>{savedFlash}</span>}
            <button onClick={onClose} style={iconBtn}><X size={16} /></button>
          </div>
        </div>

        {/* تب‌های بخش‌ها */}
        <div style={tabRow}>
          {SECTIONS.map((s) => {
            const Icon = s.icon;
            return (
              <button
                key={s.key}
                onClick={() => { setSection(s.key); setEditing(null); }}
                style={{ ...tabBtn, background: section === s.key ? 'var(--t-accent)' : 'transparent' }}
              >
                <Icon size={14} />
                {s.label}
                <span style={countChip}>{(catalogs[s.key] || []).length}</span>
              </button>
            );
          })}
        </div>

        {/* بدنه */}
        <div style={body}>
          {/* نوار عملیات */}
          <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
            <button onClick={startAdd} style={primaryBtn}>
              <Plus size={14} /> افزودن {currentSection.label}
            </button>
            <button
              onClick={() => { if (window.confirm('کاتالوگ این بخش به پیش‌فرض‌های کارگاه برمی‌گردد. مطمئنید؟')) resetCatalogSection(section); }}
              style={ghostBtn}
            >
              <RotateCcw size={13} /> بازنشانی پیش‌فرض
            </button>
          </div>

          {/* جدول */}
          <table style={table}>
            <thead>
              <tr>
                {currentSection.fields.map((f) => (
                  <th key={f} style={th}>{fieldLabel(section, f)}</th>
                ))}
                <th style={th}></th>
              </tr>
            </thead>
            <tbody>
              {list.map((item) => (
                <tr key={item.id} style={tr}>
                  {currentSection.fields.map((f) => (
                    <td key={f} style={td}>{displayValue(section, f, item)}</td>
                  ))}
                  <td style={td}>
                    <button onClick={() => startEdit(item)} style={miniBtn}>ویرایش</button>
                    <button
                      onClick={() => window.confirm(`حذف «${item.label}»؟`) && deleteCatalogItem(section, item.id)}
                      style={{ ...miniBtn, color: 'var(--t-danger-light)' }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </td>
                </tr>
              ))}
              {list.length === 0 && (
                <tr><td colSpan={currentSection.fields.length + 1} style={{ ...td, textAlign: 'center', color: 'var(--t-text-faint)', padding: 20 }}>
                  خالی است — از دکمه «افزودن» استفاده کنید
                </td></tr>
              )}
            </tbody>
          </table>

          {/* فرم ویرایش */}
          {editing && (
            <div style={editForm}>
              <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 10 }}>
                {editing.id ? 'ویرایش' : 'افزودن'} — {currentSection.label}
              </div>
              <div style={formGrid}>
                {currentSection.fields.map((f) => (
                  <label key={f} style={fieldWrap}>
                    <span style={fieldLabelStyle}>{fieldLabel(section, f)}</span>
                    {fieldInput(section, f, editing, setEditing)}
                  </label>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-start', marginTop: 4 }}>
                <button onClick={save} style={primaryBtn}><Check size={14} /> ذخیره</button>
                <button onClick={() => setEditing(null)} style={ghostBtn}>انصراف</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ── نمایش و ویرایش فیلد‌ها ── */

const LABELS = {
  common: { label: 'عنوان', code: 'کد', note: 'توضیح کارگاهی', price: 'قیمت (تومان)', unit: 'واحد' },
  materials: { thickness: 'ضخامت (mm)', sheetWidth: 'طول ورق (mm)', sheetHeight: 'عرض ورق (mm)', kerf: 'ضخامت تیغ (mm)', trim: 'حاشیه اصلاح (mm)', pricePerSqm: 'قیمت m² (تومان)' },
  bands: { thickness: 'ضخامت نوار (mm)', pricePerMeter: 'قیمت هر متر (تومان)' },
  hardware: { price: 'قیمت واحد (تومان)' },
  finishes: { pricePerSqm: 'قیمت m² (تومان)' },
};

function fieldLabel(section, f) {
  return LABELS[section]?.[f] ?? LABELS.common[f] ?? f;
}

function displayValue(section, f, item) {
  if (f === 'price' || f === 'pricePerSqm' || f === 'pricePerMeter') {
    return Number(item[f]).toLocaleString('fa-IR');
  }
  if (f === 'note' && item[f]) return item[f];
  return String(item[f] ?? '—');
}

function fieldInput(section, f, editing, setEditing) {
  const value = editing[f] ?? '';
  const isNumber = ['thickness', 'sheetWidth', 'sheetHeight', 'kerf', 'trim', 'pricePerSqm', 'pricePerMeter', 'price'].includes(f);
  if (f === 'note') {
    return (
      <textarea
        value={value}
        onChange={(e) => setEditing({ ...editing, [f]: e.target.value })}
        style={{ ...input, height: 46, resize: 'vertical' }}
      />
    );
  }
  return (
    <input
      type={isNumber ? 'number' : 'text'}
      value={value}
      onChange={(e) => setEditing({ ...editing, [f]: isNumber ? +e.target.value : e.target.value })}
      style={input}
    />
  );
}

/* ── استایل‌ها ── */
const overlay = {
  position: 'fixed', inset: 0, background: 'rgba(2,6,23,0.7)', zIndex: 1000,
  display: 'flex', alignItems: 'center', justifyContent: 'center', direction: 'rtl',
  fontFamily: 'inherit',
};
const modal = {
  width: 'min(880px, 94vw)', maxHeight: '88vh', background: 'var(--t-bg-modal)',
  border: '1px solid var(--t-border)', borderRadius: 14, display: 'flex', flexDirection: 'column',
  boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
};
const header = {
  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
  padding: '14px 18px', borderBottom: '1px solid var(--t-border)',
};
const headerBadge = {
  width: 34, height: 34, borderRadius: 8, background: 'var(--t-accent)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff',
};
const tabRow = { display: 'flex', gap: 4, padding: '10px 18px 0', flexWrap: 'wrap' };
const tabBtn = {
  display: 'flex', alignItems: 'center', gap: 6, border: 'none', cursor: 'pointer',
  fontSize: 12, fontWeight: 600, color: 'var(--t-text-soft)', padding: '7px 12px', borderRadius: 7,
};
const countChip = { fontSize: 10, background: 'var(--t-chip)', borderRadius: 999, padding: '1px 7px' };
const body = { padding: '14px 18px 18px', overflowY: 'auto' };
const table = { width: '100%', borderCollapse: 'collapse', fontSize: 12 };
const th = { textAlign: 'right', color: 'var(--t-text-faint)', fontWeight: 600, padding: '6px 8px', borderBottom: '1px solid var(--t-border)' };
const tr = { borderBottom: '1px solid var(--t-border-soft)' };
const td = { color: 'var(--t-text-soft)', padding: '7px 8px' };
const miniBtn = {
  background: 'var(--t-border)', border: '1px solid var(--t-border-strong)', color: 'var(--t-text-soft2)',
  fontSize: 11, borderRadius: 5, padding: '3px 8px', cursor: 'pointer', marginLeft: 4,
};
const primaryBtn = {
  display: 'inline-flex', alignItems: 'center', gap: 6, background: 'var(--t-accent)', color: '#fff',
  border: 'none', borderRadius: 7, padding: '7px 14px', fontSize: 12, fontWeight: 700, cursor: 'pointer',
};
const ghostBtn = {
  display: 'inline-flex', alignItems: 'center', gap: 6, background: 'var(--t-border)', color: 'var(--t-text-soft2)',
  border: '1px solid var(--t-border-strong)', borderRadius: 7, padding: '7px 14px', fontSize: 12, cursor: 'pointer',
};
const editForm = {
  marginTop: 14, background: 'var(--t-bg-panel)', border: '1px solid var(--t-border)', borderRadius: 10, padding: 14,
};
const formGrid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 10, marginBottom: 12 };
const fieldWrap = { display: 'flex', flexDirection: 'column', gap: 4 };
const fieldLabelStyle = { fontSize: 11, color: 'var(--t-text-faint)' };
const input = {
  background: 'var(--t-bg-modal)', border: '1px solid var(--t-border-strong)', borderRadius: 6, color: 'var(--t-text-soft)',
  padding: '6px 8px', fontSize: 12, outline: 'none',
};
const iconBtn = {
  background: 'var(--t-border)', border: '1px solid var(--t-border-strong)', color: 'var(--t-text-soft2)',
  width: 30, height: 30, borderRadius: 6, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
};

export default CatalogPanel;
