import React, { useState, useEffect } from 'react';
import {
  getInventoryOffcuts,
  saveOffcutToInventory,
  deleteOffcutFromInventory,
} from '../utils/offcutInventory';
import { MATERIALS_CATALOG } from '../utils/materialsConfig';
import {
  Plus,
  Trash2,
  Archive,
  Printer,
} from 'lucide-react';
import { printOffcutLabels } from '../utils/printLabel5x5';
import { NumericInput } from './NumericInput';

export function OffcutInventoryPanel({
  onActiveOffcutsChange,
  materials = MATERIALS_CATALOG,
}) {
  const [offcuts, setOffcuts] = useState(() => getInventoryOffcuts());
  const [selectedIds, setSelectedIds] = useState(() => offcuts.map((o) => o.id));

  // فرم افزودن دستی پرتی
  const materialKeys = Object.keys(materials);
  const [width, setWidth] = useState('');
  const [height, setHeight] = useState('');
  const [count, setCount] = useState(1);
  const [materialId, setMaterialId] = useState(materialKeys[0] || 'white_16');

  // اطلاع به کامپوننت والد هنگام تغییر پرتی‌ها یا انتخاب‌ها
  useEffect(() => {
    if (onActiveOffcutsChange) {
      const activeList = offcuts.filter((o) => selectedIds.includes(o.id));
      onActiveOffcutsChange(activeList);
    }
  }, [offcuts, selectedIds, onActiveOffcutsChange]);

  // افزودن دستی پرتی جدید
  const handleAddManual = (e) => {
    e.preventDefault();
    const w = Math.round(Number(width));
    const h = Math.round(Number(height));
    const qty = Math.max(1, Math.round(Number(count) || 1));

    if (w < 50 || h < 50) return;

    for (let i = 0; i < qty; i++) {
      saveOffcutToInventory({ width: w, height: h, materialId }, materialId);
    }

    const updated = getInventoryOffcuts();
    setOffcuts(updated);
    setSelectedIds(updated.map((item) => item.id));

    setWidth('');
    setHeight('');
    setCount(1);
  };

  const handleDelete = (id) => {
    const updated = deleteOffcutFromInventory(id);
    setOffcuts(updated);
    setSelectedIds((prev) => prev.filter((item) => item !== id));
  };

  const toggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === offcuts.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(offcuts.map((o) => o.id));
    }
  };

  const selectedCount = offcuts.filter((o) => selectedIds.includes(o.id)).length;
  const totalM2 = offcuts
    .reduce((sum, o) => sum + (o.width * o.height) / 1_000_000, 0)
    .toFixed(2);

  return (
    <div
      style={{
        background: 'var(--t-bg-row)',
        border: '1px solid var(--t-border)',
        borderRadius: 16,
        padding: 16,
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        fontFamily: 'inherit',
      }}
      dir="rtl"
    >
      {/* هدر پنل انبار */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 10,
          borderBottom: '1px solid var(--t-border)',
          paddingBottom: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 8,
              background: 'var(--t-warning)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Archive size={18} color="#fff" />
          </div>
          <div>
            <h4 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: 'var(--t-text)' }}>
              انبار پرتی‌های مفید (Offcut Inventory)
            </h4>
            <p style={{ margin: '2px 0 0', fontSize: 11, color: 'var(--t-text-mute)' }}>
              پرتی‌های تیک‌خورده قبل از ورق نو، با اولویت اول در چیدمان مصرف می‌شوند.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
          <span
            style={{
              background: 'var(--t-border)',
              color: 'var(--t-warning-light)',
              padding: '4px 10px',
              borderRadius: 6,
              fontWeight: 700,
              border: '1px solid var(--t-border-strong)',
            }}
          >
            فعال: {selectedCount} از {offcuts.length} قطعه ({totalM2} m²)
          </span>

          {selectedCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const active = offcuts
                  .filter((o) => selectedIds.includes(o.id))
                  .map((o, i) => ({ ...o, code: o.code || `INV-${i + 1}` }));
                printOffcutLabels(active, { materialsCatalog: materials });
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                background: 'var(--t-warning)',
                color: '#fff',
                border: 'none',
                padding: '4px 10px',
                borderRadius: 6,
                cursor: 'pointer',
                fontSize: 11,
                fontWeight: 700,
              }}
              title="چاپ لیبل ۵×۵ بارکددار برای تیکه‌های انتخاب‌شده انبار"
            >
              <Printer size={12} />
              <span>چاپ لیبل ({selectedCount})</span>
            </button>
          )}

          {offcuts.length > 0 && (
            <button
              type="button"
              onClick={toggleSelectAll}
              style={{
                background: 'var(--t-border)',
                color: 'var(--t-text-soft2)',
                border: '1px solid var(--t-border-strong)',
                padding: '4px 10px',
                borderRadius: 6,
                cursor: 'pointer',
                fontSize: 11,
              }}
            >
              {selectedCount === offcuts.length ? 'لغو انتخاب همه' : 'انتخاب همه'}
            </button>
          )}
        </div>
      </div>

      {/* فرم افزودن دستی پرتی به انبار */}
      <form
        onSubmit={handleAddManual}
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
          gap: 8,
          background: 'var(--t-bg-row2)',
          padding: 10,
          borderRadius: 10,
          border: '1px solid var(--t-border)',
          alignItems: 'center',
        }}
      >
        <NumericInput
          placeholder="طول (mm)"
          value={width}
          onChange={(val) => setWidth(val)}
          emptyValue=""
          required
          min={100}
          style={inputStyle}
        />
        <NumericInput
          placeholder="عرض (mm)"
          value={height}
          onChange={(val) => setHeight(val)}
          emptyValue=""
          required
          min={100}
          style={inputStyle}
        />
        <select
          value={materialId}
          onChange={(e) => setMaterialId(e.target.value)}
          style={selectStyle}
        >
          {Object.entries(materials).map(([key, spec]) => (
            <option key={key} value={key}>
              {spec.label}
            </option>
          ))}
        </select>
        <NumericInput
          placeholder="تعداد"
          value={count}
          onChange={(val) => setCount(val)}
          min={1}
          max={50}
          style={{ ...inputStyle, textAlign: 'center' }}
        />
        <button
          type="submit"
          style={{
            background: 'var(--t-success)',
            color: '#fff',
            border: 'none',
            padding: '7px 14px',
            borderRadius: 6,
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 5,
          }}
        >
          <Plus size={14} />
          <span>+ ثبت در انبار</span>
        </button>
      </form>

      {/* لیست پرتی‌های ذخیره‌شده در انبار */}
      {offcuts.length === 0 ? (
        <div
          style={{
            padding: '24px 16px',
            textAlign: 'center',
            color: 'var(--t-text-faint)',
            border: '1px dashed var(--t-border-strong)',
            borderRadius: 10,
            fontSize: 12,
          }}
        >
          هنوز هیچ پرتی در انبار ثبت نشده است. می‌توانید با فرم بالا یا با کلیک روی پرتی‌های بزرگ در نقشه برش، آن‌ها را ذخیره کنید.
        </div>
      ) : (
        <div
          style={{
            maxHeight: 180,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          {offcuts.map((item) => {
            const isChecked = selectedIds.includes(item.id);
            const matLabel = materials[item.materialId]?.label || item.materialId;
            const areaM2 = ((item.width * item.height) / 1_000_000).toFixed(2);

            return (
              <div
                key={item.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '7px 12px',
                  borderRadius: 8,
                  background: isChecked ? 'rgba(217, 119, 6, 0.12)' : 'var(--t-bg-row2)',
                  border: `1px solid ${isChecked ? '#b45309' : 'var(--t-border)'}`,
                  transition: 'all 0.15s ease',
                }}
              >
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    cursor: 'pointer',
                    flex: 1,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => toggleSelect(item.id)}
                    style={{ accentColor: 'var(--t-warning)', width: 15, height: 15, cursor: 'pointer' }}
                  />
                  <div>
                    <span
                      style={{
                        fontFamily: 'monospace',
                        fontWeight: 800,
                        fontSize: 13,
                        color: isChecked ? 'var(--t-warning)' : 'var(--t-text)',
                      }}
                      dir="ltr"
                    >
                      {item.width} × {item.height} mm
                    </span>
                    <span style={{ fontSize: 11, color: 'var(--t-text-mute)', marginRight: 10 }}>
                      ({matLabel} • {areaM2} m²{item.sourceLabel ? ` • ${item.sourceLabel}` : ''}{item.createdAt ? ` • ${item.createdAt}` : ''})
                    </span>
                  </div>
                </label>

                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <button
                    type="button"
                    onClick={() => printOffcutLabels([{ ...item, code: item.code || 'R-INV' }], { materialsCatalog: materials })}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--t-accent)',
                      cursor: 'pointer',
                      padding: 4,
                    }}
                    title="چاپ لیبل ۵×۵ این تیکه"
                  >
                    <Printer size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--t-danger-light)',
                      cursor: 'pointer',
                      padding: 4,
                    }}
                    title="حذف از انبار"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const inputStyle = {
  background: 'var(--t-bg-row)',
  border: '1px solid var(--t-border-strong)',
  borderRadius: 6,
  color: 'var(--t-text)',
  padding: '6px 8px',
  fontSize: 12,
  outline: 'none',
};

const selectStyle = {
  ...inputStyle,
  cursor: 'pointer',
};
