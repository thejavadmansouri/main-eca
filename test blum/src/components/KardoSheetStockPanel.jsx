"use client";
/**
 * پنل ورق‌های انبار کاردو (ERP Sheet Stock Panel)
 *
 * ورق‌های واقعی موجودی کاردو را می‌خواند و به استخر نستینگ اضافه می‌کند تا
 * چیدمان روی موجودی واقعی انجام شود. مصرف نهایی همان مسیر موجود است:
 * سند خرید کاردو از پنل «اتصال به انبار کاردو ERP».
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  X, Warehouse, RefreshCw, WifiOff, Package, Loader2, Trash2, Info,
} from 'lucide-react';
import { useDoorStore } from '../store/useDoorStore';
import { getInventoryOffcuts } from '../utils/offcutInventory';
import {
  fetchSheetStock, fetchWarehouseOptions, stockRowsToSheetPool,
  mergeErpEntriesIntoInventory, getErpEntries, materialIdFromSku, isSheetSku,
} from '../io/kardoStock.js';
import { loadSettings } from '../io/kardoApi.js';
import { MATERIALS_CATALOG } from '../utils/materialsConfig.js';
import { NumericInput } from './NumericInput';

const overlay = {
  position: 'fixed', inset: 0, background: 'rgba(2,6,23,0.72)',
  backdropFilter: 'blur(3px)', zIndex: 900, display: 'flex',
  alignItems: 'center', justifyContent: 'center', padding: 18,
};

const modal = {
  width: 'min(860px, 100%)', maxHeight: '88vh', background: 'var(--t-bg-app)',
  border: '1px solid var(--t-border-strong)', borderRadius: 14,
  display: 'flex', flexDirection: 'column', overflow: 'hidden',
  boxShadow: '0 24px 60px rgba(0,0,0,0.45)',
};

const header = {
  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
  gap: 10, padding: '12px 16px', borderBottom: '1px solid var(--t-border)',
};

const body = {
  flex: 1, overflow: 'auto', padding: '12px 16px 16px',
  display: 'flex', flexDirection: 'column', gap: 10,
};

const sectionBox = {
  border: '1px solid var(--t-border)', borderRadius: 10, padding: 10,
  background: 'var(--t-bg-panel)',
};

const label = { fontSize: 11, color: 'var(--t-text-mute)', display: 'block', marginBottom: 4 };

const select = {
  width: '100%', padding: '6px 8px', borderRadius: 7, fontSize: 12,
  border: '1px solid var(--t-border-strong)', background: 'var(--t-bg-deep)',
  color: 'var(--t-text)',
};

const primaryBtn = {
  display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 14px',
  borderRadius: 8, border: 'none', background: 'var(--t-accent)', color: '#fff',
  fontSize: 12, fontWeight: 800, cursor: 'pointer',
};

const secondaryBtn = {
  display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 12px',
  borderRadius: 8, border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-panel)', color: 'var(--t-text)', fontSize: 12,
  fontWeight: 700, cursor: 'pointer',
};

const closeBtn = {
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  width: 28, height: 28, borderRadius: 7, border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-panel)', color: 'var(--t-text-mute)', cursor: 'pointer',
};

const rowStyle = {
  display: 'grid', gridTemplateColumns: '28px 1fr 90px 110px 70px 34px',
  gap: 8, alignItems: 'center', padding: '6px 8px', borderRadius: 8,
  fontSize: 11, borderBottom: '1px solid var(--t-border)',
};

export function KardoSheetStockPanel({ onClose, onInventoryChanged }) {
  const { catalogs } = useDoorStore();
  const [warehouses, setWarehouses] = useState([]);
  const [warehouseId, setWarehouseId] = useState('');
  const [rows, setRows] = useState(null); // null = هنوز لود نشده
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(new Set());
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState(null);
  const [localVersion, setLocalVersion] = useState(0);
  const [erpTrimMm, setErpTrimMm] = useState(0);

  const catalogMaterials = useMemo(() => {
    const merged = { ...MATERIALS_CATALOG };
    (catalogs?.materials || []).forEach((m) => {
      if (m?.id) merged[m.id] = { ...merged[m.id], ...m };
    });
    return merged;
  }, [catalogs]);

  // localVersion عمداً به‌عنوان کلید بازخوانی استفاده می‌شود (مقادیر از localStorage می‌آیند)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const allOffcuts = useMemo(() => getInventoryOffcuts(), [localVersion]);
  const erpEntries = useMemo(() => getErpEntries(allOffcuts), [allOffcuts]);

  const bumpInventory = () => {
    setLocalVersion((v) => v + 1);
    onInventoryChanged?.();
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const baseUrl = loadSettings().baseUrl;
        const wh = await fetchWarehouseOptions(baseUrl);
        if (cancelled) return;
        setWarehouses(wh);
        const first = wh.find((w) => w.isActive) || wh[0];
        if (first) {
          setWarehouseId((prev) => {
            if (prev) return prev;
            handleLoad(first.id);
            return first.id;
          });
        }
      } catch (e) {
        if (!cancelled) setError(e?.message || 'خواندن انبارهای کاردو ناموفق بود');
      }
    })();
    return () => { cancelled = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleLoad = async (whId = null) => {
    const targetWarehouse = whId || warehouseId;
    if (!targetWarehouse) return;
    setError(''); setNotice(null); setLoading(true);
    try {
      const baseUrl = loadSettings().baseUrl;
      const { rows: stockRows } = await fetchSheetStock({ warehouseId: targetWarehouse, baseUrl });
      // فقط ردیف‌هایی که SKU ورق هستند (حتی اگر جستجو چیز دیگری برگردانده باشد)
      const sheetRows = (stockRows || []).filter((r) => isSheetSku(r?.product?.sku));
      setRows(sheetRows);
      setSelected(new Set(sheetRows.map((r) => r.id)));
      if (!sheetRows.length) {
        setNotice({ kind: 'info', text: 'ورقی با پیشوند SKU «KAI-MAT-» در این انبار یافت نشد.' });
      }
    } catch (e) {
      setError(e?.message || 'خواندن موجودی کاردو ناموفق بود');
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  const parsed = useMemo(
    () => (rows ? stockRowsToSheetPool(rows, { catalogMaterials, trimMm: erpTrimMm }) : null),
    [rows, catalogMaterials, erpTrimMm],
  );

  const selectedEntries = useMemo(() => {
    if (!parsed) return [];
    const wanted = new Set(selected);
    return parsed.entries.filter((e) => {
      const rowId = e.erp?.rowId;
      return rowId && wanted.has(rowId);
    });
  }, [parsed, selected]);

  const handleImport = () => {
    if (!selectedEntries.length) return;
    setImporting(true);
    try {
      const { merged, added, skippedDuplicates } = mergeErpEntriesIntoInventory(
        selectedEntries, allOffcuts,
      );
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem('cabinet_studio_offcuts', JSON.stringify(merged));
      }
      bumpInventory();
      setNotice({
        kind: 'ok',
        text: `${added} ورق به استخر نستینگ اضافه شد${skippedDuplicates ? ` · ${skippedDuplicates} تکراری رد شد` : ''}. حالا «برش ورق» را دوباره اجرا کنید.`,
      });
    } catch (e) {
      setNotice({ kind: 'err', text: e?.message || 'ایمپورت ناموفق بود' });
    } finally {
      setImporting(false);
    }
  };

  const handleRemoveEntry = (entryId) => {
    const list = getInventoryOffcuts().filter((item) => item.id !== entryId);
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem('cabinet_studio_offcuts', JSON.stringify(list));
    }
    bumpInventory();
  };

  return (
    <div style={overlay} onClick={onClose} dir="rtl">
      <div style={modal} onClick={(e) => e.stopPropagation()}>
        {/* هدر */}
        <div style={header}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 34, height: 34, borderRadius: 9, background: 'rgba(6,182,212,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Warehouse size={18} color="#22d3ee" />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: 15, color: 'var(--t-text)' }}>ورق‌های انبار کاردو (ERP)</h3>
              <span style={{ fontSize: 10.5, color: 'var(--t-text-faint)' }}>
                چیدمان روی موجودی واقعی — حواله مصرف ورق به سفارش تولید در پل ERP
              </span>
            </div>
          </div>
          <button onClick={onClose} style={closeBtn}><X size={16} /></button>
        </div>

        <div style={body}>
          {/* انتخاب انبار + حاشیه برش */}
          <div style={sectionBox}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: 180 }}>
                <label style={label}>انبار مقصد:</label>
                <select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} style={select}>
                  {warehouses.length === 0 && <option value="">— ابتدا از پل ERP وارد شوید —</option>}
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </select>
              </div>
              <div style={{ width: 100 }}>
                <label style={label}>حاشیه برش (mm):</label>
                <NumericInput
                  min={0} max={50} value={erpTrimMm}
                  onChange={(val) => setErpTrimMm(Math.max(0, Number(val) || 0))}
                  style={{ ...select, fontFamily: 'monospace' }}
                  title="حاشیه دور برش برای ورق‌های ERP (پیش‌فرض ۰ — ورق‌های موجود انبار قبلاً لبه‌برداری شده‌اند)"
                />
              </div>
              <button type="button" onClick={() => handleLoad()} disabled={loading || !warehouseId} style={secondaryBtn}>
                {loading ? <Loader2 size={14} /> : <RefreshCw size={14} />}
                <span>{loading ? 'در حال خواندن…' : 'خواندن موجودی'}</span>
              </button>
            </div>
          </div>

          {error && (
            <div style={{ ...sectionBox, borderColor: 'rgba(239,68,68,0.4)', background: 'rgba(239,68,68,0.08)', color: '#f87171', fontSize: 11.5, fontWeight: 600 }}>
              <WifiOff size={14} style={{ verticalAlign: 'middle', marginLeft: 4 }} />
              {error}
            </div>
          )}
          {notice && (
            <div style={{
              ...sectionBox,
              borderColor: notice.kind === 'ok' ? 'rgba(74,222,128,0.4)' : notice.kind === 'err' ? 'rgba(239,68,68,0.4)' : 'rgba(56,189,248,0.4)',
              background: notice.kind === 'ok' ? 'rgba(74,222,128,0.08)' : notice.kind === 'err' ? 'rgba(239,68,68,0.08)' : 'rgba(56,189,248,0.08)',
              color: notice.kind === 'ok' ? '#4ade80' : notice.kind === 'err' ? '#f87171' : '#38bdf8',
              fontSize: 11.5, fontWeight: 600,
            }}>
              <Info size={14} style={{ verticalAlign: 'middle', marginLeft: 4 }} />
              {notice.text}
            </div>
          )}

          {/* جدول ورق‌ها */}
          {parsed && parsed.rows.length > 0 && (
            <div style={sectionBox}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <strong style={{ fontSize: 12, color: 'var(--t-text)' }}>
                  ورق‌های یافت‌شده ({parsed.rows.length} ردیف)
                </strong>
                <button type="button" onClick={handleImport} disabled={importing || selectedEntries.length === 0} style={primaryBtn}>
                  {importing ? <Loader2 size={14} /> : <Package size={14} />}
                  <span>افزودن {selectedEntries.length} ورق به نستینگ</span>
                </button>
              </div>
              <div style={rowStyle}>
                <input
                  type="checkbox"
                  checked={selected.size === parsed.rows.length && parsed.rows.length > 0}
                  onChange={(e) => setSelected(e.target.checked ? new Set(parsed.rows.map((r) => r.id ?? r.rowId)) : new Set())}
                  style={{ accentColor: 'var(--t-accent)' }}
                />
                <span style={{ fontSize: 10, color: 'var(--t-text-mute)', fontWeight: 700 }}>کالا</span>
                <span style={{ fontSize: 10, color: 'var(--t-text-mute)', fontWeight: 700 }}>متریال نستینگ</span>
                <span style={{ fontSize: 10, color: 'var(--t-text-mute)', fontWeight: 700 }}>موقعیت</span>
                <span style={{ fontSize: 10, color: 'var(--t-text-mute)', fontWeight: 700 }}>تعداد</span>
                <span />
              </div>
              <div style={{ maxHeight: 260, overflow: 'auto' }}>
                {parsed.rows.map((row) => {
                  const rowKey = row.id ?? row.rowId;
                  const materialId = materialIdFromSku(row.sku);
                  const spec = catalogMaterials[materialId];
                  return (
                    <div key={rowKey} style={{ ...rowStyle, background: selected.has(rowKey) ? 'var(--t-bg-deep)' : 'transparent' }}>
                      <input
                        type="checkbox"
                        checked={selected.has(rowKey)}
                        onChange={(e) => {
                          const next = new Set(selected);
                          if (e.target.checked) next.add(rowKey); else next.delete(rowKey);
                          setSelected(next);
                        }}
                        style={{ accentColor: 'var(--t-accent)' }}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {row.productName || row.sku}
                        </div>
                        <div style={{ fontSize: 9, fontFamily: 'monospace', color: 'var(--t-text-faint)' }}>{row.sku}</div>
                      </div>
                      <div>
                        <span style={{ color: spec?.badgeColor || 'var(--t-accent)', fontWeight: 700 }}>
                          {spec?.label || materialId}
                        </span>
                        <div style={{ fontSize: 9, fontFamily: 'monospace', color: 'var(--t-text-faint)' }}>
                          {spec?.sheetWidth}×{spec?.sheetHeight} mm
                        </div>
                      </div>
                      <div style={{ fontSize: 10.5, color: 'var(--t-text-mute)' }}>
                        {row.locationName ?? row.location?.name ?? '—'}
                      </div>
                      <strong style={{ fontSize: 13, fontFamily: 'monospace', color: 'var(--t-accent)' }}>
                        {row.quantity}
                      </strong>
                      <span />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ورق‌های واردشدهٔ فعلی */}
          {erpEntries.length > 0 && (
            <div style={sectionBox}>
              <strong style={{ fontSize: 12, color: 'var(--t-text)' }}>
                ورق‌های ERP در استخر نستینگ: {erpEntries.length}
              </strong>
              <div style={{ maxHeight: 140, overflow: 'auto', marginTop: 6 }}>
                {erpEntries.map((entry) => (
                  <div key={entry.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '3px 4px', fontSize: 10.5, borderBottom: '1px solid var(--t-border)' }}>
                    <span style={{ color: 'var(--t-text-mute)' }}>
                      {entry.sourceLabel} — {entry.width}×{entry.height}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveEntry(entry.id)}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 3, padding: '2px 7px',
                        borderRadius: 5, border: '1px solid rgba(239,68,68,0.35)',
                        background: 'rgba(239,68,68,0.08)', color: '#f87171',
                        fontSize: 9.5, fontWeight: 700, cursor: 'pointer',
                      }}
                    >
                      <Trash2 size={11} /> حذف
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div style={{ padding: '8px 16px', borderTop: '1px solid var(--t-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 10, color: 'var(--t-text-faint)' }}>
            پس از نستینگ، حواله مصرف ورق‌ها را از «اتصال به انبار کاردو ERP» برای سفارش تولید ثبت کنید.
          </span>
          <button type="button" onClick={onClose} style={closeBtn}>بستن</button>
        </div>
      </div>
    </div>
  );
}
