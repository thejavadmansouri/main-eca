import React, { useMemo, useState } from 'react';
import { Cpu, Grid3x3, Wrench, Package, Ruler } from 'lucide-react';
import {
  clusterIdenticalParts,
  suggestGridNesting,
  computeCncParams,
} from '../utils/nestingCnc';

/**
 * پنل پیشنهاد CNC (CNC Suggestions)
 *
 * روی همان لیست قطعات خام NestingPanel کار می‌کند و سه چیز می‌دهد:
 *   ۱. خوشه‌های قطعه یکسان — «۲۰ درب هم‌شکل» با پیشنهاد گرید روی ورق
 *   ۲. خلاصه ابزار لازم (فریز/مته) برای کل پروژه
 *   ۳. پارامتر پیش‌فرض ماشین‌کاری هر خوشه (عمق/پله/تَب/فاصله)
 */
export function CncSuggestionsPanel({ parts = [], sheetWidth = 3660, sheetHeight = 1830, kerf = 4, trim = 10 }) {
  const [expandedKey, setExpandedKey] = useState(null);

  const clusters = useMemo(() => clusterIdenticalParts(parts), [parts]);

  const suggestions = useMemo(() => {
    return clusters.slice(0, 8).map((g) => ({
      ...g,
      grid: suggestGridNesting(g, sheetWidth, sheetHeight, kerf, trim, 8),
      cnc: computeCncParams({ ...g.sample, thickness: g.sample.thickness }),
    }));
  }, [clusters, sheetWidth, sheetHeight, kerf, trim]);

  const toolSummary = useMemo(() => {
    const tools = new Map();
    parts.slice(0, 400).forEach((p) => {
      const cnc = computeCncParams(p);
      const bitKey = `فریز ${cnc.bitDiameter}mm`;
      tools.set(bitKey, (tools.get(bitKey) || 0) + (p.count || 1));
      (cnc.holeOps.length ? cnc.holeOps : partDefaultHoles(p)).forEach((h) => {
        const drillKey = `مته ⌀${h.d}mm`;
        tools.set(drillKey, (tools.get(drillKey) || 0) + (p.count || 1));
      });
    });
    return [...tools.entries()].map(([tool, count]) => ({ tool, count }));
  }, [parts]);

  if (!parts.length) return null;

  const identical = suggestions.filter((s) => s.count >= 4);

  return (
    <div style={panelStyle}>
      {/* هدر */}
      <div style={headerRow}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={badge}>
            <Cpu size={15} color="#fff" />
          </div>
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--t-text-soft)' }}>
            پیشنهاد CNC و خوشه‌های یکسان
          </span>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {toolSummary.map((t) => (
            <span key={t.tool} style={toolChip}>
              <Wrench size={11} color="var(--t-accent-light)" />
              {t.tool} <b style={{ color: 'var(--t-text)' }}>×{t.count}</b>
            </span>
          ))}
        </div>
      </div>

      {/* خوشه‌های یکسان */}
      {identical.length > 0 && (
        <div style={clusterGrid}>
          {identical.map((s) => (
            <div
              key={s.key}
              style={{ ...clusterCard, borderColor: expandedKey === s.key ? 'var(--t-accent-light)' : 'var(--t-border)' }}
              onClick={() => setExpandedKey(expandedKey === s.key ? null : s.key)}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--t-text)' }}>
                  {s.names[0]} {s.names.length > 1 ? `(+${s.names.length - 1} نام دیگر)` : ''}
                </span>
                <span style={countChip}>{s.count} عدد</span>
              </div>
              <div style={{ fontSize: 11, color: 'var(--t-text-mute)', marginTop: 4 }}>
                ابعاد {s.width}×{s.height}mm
              </div>

              {s.grid.fitsSheet && (
                <div style={{ fontSize: 11, color: 'var(--t-accent-light)', marginTop: 6, display: 'flex', gap: 10 }}>
                  <span>
                    <Grid3x3 size={11} style={{ verticalAlign: 'middle' }} /> پیشنهاد: {s.grid.columns}×{s.grid.rows} در هر ورق
                    {s.grid.rotated ? ' (چرخیده)' : ''}
                  </span>
                  <span>
                    <Package size={11} style={{ verticalAlign: 'middle' }} /> {s.grid.sheetsNeeded} ورق — پوشش {s.grid.coveragePercent}٪
                  </span>
                </div>
              )}

              {expandedKey === s.key && (
                <div style={cncDetail}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                    <Wrench size={11} />
                    <span>ابزار: {s.cnc.bitDiameter}mm — عمق {s.cnc.cutDepthMm}mm در {s.cnc.passes} پله</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                    <Ruler size={11} />
                    <span>فاصله بین قطعات: {s.cnc.spacingMm}mm — تَب: {s.cnc.tabs} عدد</span>
                  </div>
                  <div style={{ color: 'var(--t-text-faint)', marginTop: 4 }}>{s.cnc.feedNote}</div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {identical.length === 0 && (
        <div style={{ fontSize: 11, color: 'var(--t-text-faint)', marginTop: 8 }}>
          خوشه‌ای با ۴ قطعه یکسان یا بیشتر یافت نشد — بهینه‌ساز عمومی گیلوتین اجرا شده است.
        </div>
      )}
    </div>
  );
}

/** سوراخ‌های پیش‌فرض یک قطعه درب برای خلاصه ابزار */
function partDefaultHoles(part) {
  if (!part.isDoor && !part.hasHingeDrill) return [];
  const height = Number(part.length ?? part.height ?? 0);
  const hingeCount = height <= 900 ? 2 : height <= 1600 ? 3 : height <= 2100 ? 4 : 5;
  return Array.from({ length: hingeCount }, () => ({ d: 35 }));
}

/* ── استایل‌ها ── */
const panelStyle = {
  background: 'var(--t-bg-modal)',
  border: '1px solid var(--t-border)',
  borderRadius: 10,
  padding: '10px 14px',
  marginTop: 10,
};

const headerRow = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: 8,
};

const badge = {
  width: 26,
  height: 26,
  borderRadius: 6,
  background: '#7c3aed',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
};

const toolChip = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  fontSize: 10,
  background: 'var(--t-border)',
  padding: '3px 8px',
  borderRadius: 999,
  color: 'var(--t-text-mute)',
};

const clusterGrid = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
  gap: 8,
  marginTop: 10,
};

const clusterCard = {
  background: 'var(--t-bg-panel)',
  border: '1px solid var(--t-border)',
  borderRadius: 8,
  padding: '8px 10px',
  cursor: 'pointer',
  transition: 'border-color 0.15s ease',
};

const countChip = {
  fontSize: 10,
  fontWeight: 800,
  background: '#7c3aed',
  color: '#fff',
  borderRadius: 999,
  padding: '2px 8px',
};

const cncDetail = {
  marginTop: 8,
  paddingTop: 8,
  borderTop: '1px dashed var(--t-border-strong)',
  fontSize: 11,
  color: 'var(--t-text-soft2)',
  display: 'flex',
  flexDirection: 'column',
  gap: 3,
};

export default CncSuggestionsPanel;
