import React, { useMemo, useState, useEffect } from 'react';
import { X, Printer, Loader2, FileText } from 'lucide-react';
import { useDoorStore } from '../store/useDoorStore';
import {
  computeElevation,
  buildCutListGroups,
  buildHardwareSummary,
  generateTrackingQr,
  printShopDrawingHtml,
} from '../utils/shopDrawing';

const overlay = {
  position: 'fixed', inset: 0, background: 'rgba(2,6,23,0.72)',
  backdropFilter: 'blur(4px)', zIndex: 900, display: 'flex',
  alignItems: 'center', justifyContent: 'center', padding: 18,
};

const modal = {
  width: 'min(700px, 100%)', maxHeight: '88vh', background: 'var(--t-bg-app)',
  border: '1px solid var(--t-border-strong)', borderRadius: 16,
  display: 'flex', flexDirection: 'column', overflow: 'hidden',
  boxShadow: '0 24px 60px rgba(0,0,0,0.45)',
};

const closeBtn = {
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  width: 28, height: 28, borderRadius: 7, border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-panel)', color: 'var(--t-text-mute)', cursor: 'pointer',
};

export function ShopDrawingModal({ orderItemId, onClose }) {
  const { orderList } = useDoorStore();
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [busy, setBusy] = useState(false);

  const item = useMemo(
    () => orderList.find((o) => o.id === orderItemId) || null,
    [orderList, orderItemId],
  );

  const elevation = useMemo(() => {
    if (!item) return null;
    return computeElevation(item.recipeConfig || item);
  }, [item]);

  const cutListGroups = useMemo(
    () => (item ? buildCutListGroups(item.parts || []) : []),
    [item],
  );

  const hardwareSummary = useMemo(
    () => (item ? buildHardwareSummary(item.hardwareList || []) : []),
    [item],
  );

  const productionSummary = useMemo(
    () => (item?.productionSummary || []),
    [item],
  );

  useEffect(() => {
    if (!item) return;
    generateTrackingQr(item.id, '').then(setQrDataUrl);
  }, [item]);

  const handlePrint = () => {
    if (!item || !elevation) return;
    setBusy(true);
    try {
      const html = printShopDrawingHtml({
        title: 'نقشهٔ کارگاهی',
        orderCode: '',
        unitTitle: item.title || '',
        config: item.recipeConfig || item,
        elevation,
        cutListGroups,
        hardwareSummary,
        productionSummary,
        notes: item.notes || [],
        qrDataUrl,
      });
      const win = window.open('', '_blank');
      if (win) {
        win.document.open();
        win.document.write(html);
        win.document.close();
      } else {
        alert('پنجرهٔ چاپ مسدود شد — لطفاً popup blocker را غیرفعال کنید.');
      }
    } catch (e) {
      alert(`خطا در تولید نقشه: ${e?.message || 'نامشخص'}`);
    } finally {
      setBusy(false);
    }
  };

  if (!item || !elevation) return null;

  const totalParts = (item.parts || []).reduce((s, p) => s + (p.count || 1), 0);

  return (
    <div style={overlay} onClick={onClose} dir="rtl">
      <div style={modal} onClick={(e) => e.stopPropagation()}>
        {/* هدر */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '14px 18px', borderBottom: '1px solid var(--t-border)',
          background: 'linear-gradient(135deg, var(--t-bg-panel), var(--t-bg-app))',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 38, height: 38, borderRadius: 10, display: 'flex',
              alignItems: 'center', justifyContent: 'center',
              background: 'linear-gradient(135deg, rgba(99,102,241,0.2), rgba(99,102,241,0.05))',
              border: '1px solid rgba(99,102,241,0.3)',
            }}>
              <FileText size={20} color="#818cf8" />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: 15, color: 'var(--t-text)', fontWeight: 800 }}>
                نقشهٔ کارگاهی — {item.title}
              </h3>
              <span style={{ fontSize: 10.5, color: 'var(--t-text-faint)' }}>
                {totalParts} قطعه · {item.height}×{item.width}×{item.depth} mm
              </span>
            </div>
          </div>
          <button onClick={onClose} style={closeBtn}><X size={16} /></button>
        </div>

        {/* بدنه — پیش‌نمایش ساده */}
        <div style={{ flex: 1, overflow: 'auto', padding: '14px 18px' }}>
          <div style={{
            border: '1px solid var(--t-border)', borderRadius: 10,
            background: 'var(--t-bg-deep)', padding: 10, marginBottom: 10,
          }}>
            <strong style={{ fontSize: 12, color: 'var(--t-text)' }}>پیش‌نمایش نمای روبه‌روی</strong>
            <div style={{ marginTop: 6, textAlign: 'center' }}>
              <ShopDrawingPreview elevation={elevation} />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div style={{
              border: '1px solid var(--t-border)', borderRadius: 10,
              background: 'var(--t-bg-panel)', padding: 10,
            }}>
              <strong style={{ fontSize: 12, color: 'var(--t-text)' }}>یراق‌آلات</strong>
              <div style={{ marginTop: 4 }}>
                {hardwareSummary.map((h) => (
                  <div key={h.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, padding: '2px 0', color: 'var(--t-text-mute)' }}>
                    <span>{h.label}</span>
                    <span style={{ fontFamily: 'monospace', fontWeight: 700, color: 'var(--t-text)' }}>×{h.qty}</span>
                  </div>
                ))}
              </div>
            </div>
            <div style={{
              border: '1px solid var(--t-border)', borderRadius: 10,
              background: 'var(--t-bg-panel)', padding: 10,
            }}>
              <strong style={{ fontSize: 12, color: 'var(--t-text)' }}>توالی تولید</strong>
              <div style={{ marginTop: 4, display: 'flex', flexWrap: 'wrap', gap: 3 }}>
                {(productionSummary || []).map((st) => (
                  <span key={st.id} style={{
                    padding: '2px 8px', borderRadius: 4, background: 'var(--t-bg-deep)',
                    fontSize: 10, fontWeight: 700, color: 'var(--t-text-mute)',
                  }}>
                    {st.title}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* فوتر */}
        <div style={{
          padding: '10px 18px', borderTop: '1px solid var(--t-border)',
          display: 'flex', justifyContent: 'flex-end', gap: 8,
        }}>
          <button type="button" onClick={onClose} style={closeBtn}>بستن</button>
          <button
            type="button"
            onClick={handlePrint}
            disabled={busy}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 18px',
              borderRadius: 8, border: 'none', background: 'var(--t-accent)', color: '#fff',
              fontSize: 12, fontWeight: 800, cursor: 'pointer',
            }}
          >
            {busy ? <Loader2 size={14} /> : <Printer size={14} />}
            <span>چاپ نقشهٔ A4</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/** SVG سادهٔ نمای روبه‌روی برای پیش‌نمایش در مودال */
function ShopDrawingPreview({ elevation }) {
  const W = elevation.widthMm;
  const H = elevation.heightMm;
  const pad = 40;
  const vbW = W + pad * 2;
  const vbH = H + pad * 2;

  return (
    <svg
      viewBox={`${-pad} ${-pad} ${vbW} ${vbH}`}
      style={{ width: '100%', maxHeight: 280, maxWidth: 400 }}
      fontFamily="Vazirmatn, sans-serif"
    >
      <rect x={0} y={0} width={W} height={H} fill="#fff" stroke="#334155" strokeWidth={2} rx={3} />
      {elevation.plinthHeightMm > 0 && (
        <rect x={0} y={H - elevation.plinthHeightMm} width={W} height={elevation.plinthHeightMm} fill="#e2e8f0" stroke="#94a3b8" strokeWidth={1} />
      )}
      {(elevation.fronts || []).map((f, i) => (
        <g key={i}>
          <rect x={f.x} y={f.y} width={f.w} height={f.h} fill={f.role === 'drawer_front' ? '#e2e8f0' : '#f1f5f9'} stroke="#475569" strokeWidth={1.2} rx={2} />
          <text x={f.x + f.w / 2} y={f.y + f.h / 2 + 3} textAnchor="middle" fontSize={Math.min(10, f.w / 9)} fill="#334155" fontWeight="600">{f.label}</text>
        </g>
      ))}
      {(elevation.hingeHoles || []).map((h, i) => (
        <circle key={`h${i}`} cx={h.x} cy={h.y} r={h.r} fill="none" stroke="#3b82f6" strokeWidth={1.2} strokeDasharray="4 2" />
      ))}
      {(elevation.handlePositions || []).map((h, i) => (
        <rect key={`hd${i}`} x={h.x - h.w / 2} y={h.y - h.h / 2} width={h.w} height={h.h} rx={3} fill="#334155" />
      ))}
    </svg>
  );
}
