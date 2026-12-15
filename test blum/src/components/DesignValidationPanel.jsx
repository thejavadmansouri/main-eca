import React, { useMemo, useState } from 'react';
import {
  X,
  ShieldCheck,
  CircleAlert,
  Info,
  AlertTriangle,
  Crosshair,
  Loader2,
  Plus,
  RotateCcw,
  Sliders,
  Trash2,
} from 'lucide-react';
import { useDoorStore } from '../store/useDoorStore';
import { validateDesign } from '../utils/designValidation';
import { NumericInput } from './NumericInput';
import { normalizeDesignRules } from '../utils/iranDesignRulesEngine';

/** اعداد فارسی — همان سبک بقیهٔ اپ (toLocaleString fa-IR) */
function faNum(value) {
  return Number(value || 0).toLocaleString('fa-IR');
}

const SEVERITY_META = {
  blocker: {
    label: 'مسدودکننده',
    color: '#f87171',
    bg: 'rgba(239,68,68,0.08)',
    border: 'rgba(239,68,68,0.30)',
    icon: <CircleAlert size={15} />,
  },
  warning: {
    label: 'هشدار',
    color: '#fbbf24',
    bg: 'rgba(251,191,36,0.08)',
    border: 'rgba(251,191,36,0.30)',
    icon: <AlertTriangle size={15} />,
  },
  info: {
    label: 'اطلاع',
    color: '#38bdf8',
    bg: 'rgba(56,189,248,0.08)',
    border: 'rgba(56,189,248,0.30)',
    icon: <Info size={15} />,
  },
};

const overlay = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(2,6,23,0.72)',
  backdropFilter: 'blur(4px)',
  zIndex: 900,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 18,
};

const modal = {
  width: 'min(780px, 100%)',
  maxHeight: '88vh',
  background: 'var(--t-bg-app)',
  border: '1px solid var(--t-border-strong)',
  borderRadius: 16,
  display: 'flex',
  flexDirection: 'column',
  overflow: 'hidden',
  boxShadow: '0 24px 60px rgba(0,0,0,0.45), 0 0 0 1px rgba(255,255,255,0.03)',
};

const header = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 10,
  padding: '12px 16px',
  borderBottom: '1px solid var(--t-border)',
};

const body = {
  flex: 1,
  overflow: 'auto',
  padding: '12px 16px 16px',
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
};

const chip = (active, meta) => ({
  display: 'flex',
  alignItems: 'center',
  gap: 5,
  padding: '5px 11px',
  borderRadius: 999,
  border: `1px solid ${active ? meta.color : 'var(--t-border-strong)'}`,
  background: active ? meta.bg : 'transparent',
  color: active ? meta.color : 'var(--t-text-mute)',
  fontSize: 11,
  fontWeight: 700,
  cursor: 'pointer',
  transition: 'all 120ms ease',
  userSelect: 'none',
});

const issueCard = (meta) => ({
  border: `1px solid ${meta.border}`,
  background: meta.bg,
  borderRadius: 10,
  padding: '10px 12px',
  display: 'flex',
  gap: 10,
  alignItems: 'flex-start',
  transition: 'border-color 120ms ease, background 120ms ease',
});

const jumpBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '3px 9px',
  borderRadius: 6,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-panel)',
  color: 'var(--t-text)',
  fontSize: 10.5,
  fontWeight: 700,
  cursor: 'pointer',
  flexShrink: 0,
};

/**
 * پنل بازرسی طراحی (Design Validation Panel)
 * همهٔ قواعد از موتورهای مشترک ۲D/۳D و بلوم تغذیه می‌شوند — بدون منطق موازی.
 */
export function DesignValidationPanel({ open, onClose, onSelectUnit }) {
  const {
    wallUnits,
    roomConfig,
    orderList,
    addProjectDesignRule,
    updateProjectDesignRule,
    toggleProjectDesignRule,
    removeProjectDesignRule,
    resetProjectDesignRules,
  } = useDoorStore();
  const [filter, setFilter] = useState('all');
  const [activePanelTab, setActivePanelTab] = useState('issues'); // 'issues' | 'rules'
  const [newRuleTitle, setNewRuleTitle] = useState('');
  const [newRuleMetric, setNewRuleMetric] = useState('custom_unit_min_width_mm');
  const [newRuleValue, setNewRuleValue] = useState(350);
  const [jumping, setJumping] = useState(null);

  const result = useMemo(
    () =>
      open
        ? validateDesign({ wallUnits, room: roomConfig, orderList })
        : null,
    [open, wallUnits, roomConfig, orderList],
  );

  if (!open || !result) return null;
  const { issues, summary, ergonomics } = result;
  const designRules = normalizeDesignRules(roomConfig?.designRules);

  const filtered =
    filter === 'all' ? issues : issues.filter((i) => i.severity === filter);

  const handleJump = (unitId) => {
    if (!unitId || !onSelectUnit) return;
    setJumping(unitId);
    try {
      onSelectUnit(unitId);
    } finally {
      setTimeout(() => {
        setJumping(null);
        onClose?.();
      }, 120);
    }
  };

  const counts = [
    { key: 'all', label: 'همه', count: issues.length, meta: { color: 'var(--t-text)' } },
    { key: 'blocker', label: 'مسدودکننده', count: summary.blockers, meta: SEVERITY_META.blocker },
    { key: 'warning', label: 'هشدار', count: summary.warnings, meta: SEVERITY_META.warning },
    { key: 'info', label: 'اطلاع', count: summary.infos, meta: SEVERITY_META.info },
  ];

  return (
    <div style={overlay} onClick={onClose} dir="rtl">
      <div style={modal} role="dialog" aria-modal="true" aria-label="بازرسی طراحی" onClick={(e) => e.stopPropagation()}>
        {/* هدر */}
        <div style={{
          ...header,
          background: 'linear-gradient(135deg, var(--t-bg-panel) 0%, var(--t-bg-app) 100%)',
          padding: '14px 18px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 10,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background:
                  summary.blockers > 0
                    ? 'linear-gradient(135deg, rgba(239,68,68,0.25), rgba(239,68,68,0.08))'
                    : summary.warnings > 0
                      ? 'linear-gradient(135deg, rgba(251,191,36,0.25), rgba(251,191,36,0.08))'
                      : 'linear-gradient(135deg, rgba(34,197,94,0.25), rgba(34,197,94,0.08))',
                border: `1px solid ${
                  summary.blockers > 0 ? 'rgba(239,68,68,0.35)'
                  : summary.warnings > 0 ? 'rgba(251,191,36,0.35)'
                  : 'rgba(34,197,94,0.35)'
                }`,
              }}
            >
              {summary.blockers > 0 ? (
                <CircleAlert size={20} color="#f87171" />
              ) : summary.warnings > 0 ? (
                <AlertTriangle size={20} color="#fbbf24" />
              ) : (
                <ShieldCheck size={20} color="#4ade80" />
              )}
            </div>
            <div style={{ flex: 1 }}>
              <h3 style={{ margin: 0, fontSize: 15.5, color: 'var(--t-text)', fontWeight: 800 }}>
                بازرسی طراحی
              </h3>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 3 }}>
                <span style={{ fontSize: 10.5, color: 'var(--t-text-faint)' }}>
                  قواعد مهندسی از موتور چیدمان ۲D/۳D و استاندارد بلوم
                </span>
              </div>
              {/* نوار سلامت */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 5 }}>
                <div style={{ flex: 1, maxWidth: 200, height: 4, borderRadius: 999, background: 'var(--t-border)', overflow: 'hidden', display: 'flex' }}>
                  {summary.blockers > 0 && (
                    <div style={{ width: `${(summary.blockers / Math.max(1, issues.length)) * 100}%`, background: '#ef4444' }} />
                  )}
                  {summary.warnings > 0 && (
                    <div style={{ width: `${(summary.warnings / Math.max(1, issues.length)) * 100}%`, background: '#fbbf24' }} />
                  )}
                  {summary.infos > 0 && (
                    <div style={{ width: `${(summary.infos / Math.max(1, issues.length)) * 100}%`, background: '#38bdf8' }} />
                  )}
                  {issues.length === 0 && <div style={{ width: '100%', background: '#22c55e' }} />}
                </div>
                <span style={{ fontSize: 9.5, fontFamily: 'monospace', color: 'var(--t-text-faint)' }}>
                  {summary.blockers > 0 ? `${faNum(summary.blockers)} خطا` : ''}{' '}
                  {summary.warnings > 0 ? `${faNum(summary.warnings)} هشدار` : ''}{' '}
                  {summary.warnings === 0 && summary.blockers === 0 ? '✓ سالم' : ''}
                </span>
              </div>
            </div>
          </div>
          <button onClick={onClose} style={closeBtn} title="بستن">
            <X size={16} />
          </button>
        </div>

        {/* سوییچ بین تب بازرسی زنده و موتور قوانین استاندارد ایران */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            flexWrap: 'wrap',
            padding: '10px 16px 0',
          }}
        >
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              onClick={() => setActivePanelTab('issues')}
              style={chip(activePanelTab === 'issues', { color: 'var(--t-accent)', bg: 'rgba(2,132,199,0.12)' })}
            >
              <ShieldCheck size={13} />
              <span>بازرسی زنده ({faNum(issues.length)})</span>
            </button>
            <button
              type="button"
              onClick={() => setActivePanelTab('rules')}
              style={chip(activePanelTab === 'rules', { color: 'var(--t-accent)', bg: 'rgba(2,132,199,0.12)' })}
            >
              <Sliders size={13} />
              <span>قوانین استاندارد ایران ({faNum(designRules.length)})</span>
            </button>
          </div>
          {ergonomics && (
            <span style={{ fontSize: 10.5, color: 'var(--t-text-mute)' }}>
              مثلث کار: {ergonomics.trianglePerimeterMm ? `${faNum(ergonomics.trianglePerimeterMm)}mm` : '—'} | سینک تا گاز: {ergonomics.sinkToStoveMm !== null ? `${faNum(ergonomics.sinkToStoveMm)}mm` : '—'}
            </span>
          )}
        </div>

        {activePanelTab === 'issues' && (
          <>
        {/* فیلترها */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
            padding: '10px 16px 0',
          }}
        >
          {counts.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => setFilter(c.key)}
              style={chip(filter === c.key, c.meta)}
            >
              <span>
                {c.label}: {faNum(c.count)}
              </span>
            </button>
          ))}
        </div>

        {/* فهرست issues */}
        <div style={body}>
          {filtered.length === 0 ? (
            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                color: 'var(--t-text-faint)',
                fontSize: 12.5,
                padding: 30,
              }}
            >
              <ShieldCheck size={40} color="#4ade80" />
              <strong style={{ color: 'var(--t-text)' }}>
                {filter === 'all' ? 'هیچ مشکل مهندسی یافت نشد' : 'در این فیلتر موردی نیست'}
              </strong>
              <span style={{ fontSize: 11 }}>
                طراحی از نظر قواعد چیدمان و یراق بلوم سالم است.
              </span>
            </div>
          ) : (
            filtered.map((issue) => {
              const meta = SEVERITY_META[issue.severity] || SEVERITY_META.info;
              const jumpable =
                Boolean(issue.unitIds?.length) && Boolean(onSelectUnit) && issue.unitIds[0];
              return (
                <div key={issue.id} style={issueCard(meta)}>
                  <div
                    style={{
                      color: meta.color,
                      marginTop: 1,
                      flexShrink: 0,
                      display: 'flex',
                    }}
                  >
                    {meta.icon}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        flexWrap: 'wrap',
                      }}
                    >
                      <strong style={{ fontSize: 12, color: 'var(--t-text)' }}>
                        {issue.title}
                      </strong>
                      <span
                        style={{
                          fontSize: 9,
                          padding: '1px 6px',
                          borderRadius: 4,
                          background: meta.bg,
                          border: `1px solid ${meta.border}`,
                          color: meta.color,
                          fontWeight: 700,
                        }}
                      >
                        {meta.label}
                      </span>
                      <span
                        style={{
                          fontSize: 9,
                          fontFamily: 'monospace',
                          color: 'var(--t-text-faint)',
                        }}
                      >
                        {issue.code}
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: 11,
                        color: 'var(--t-text-mute)',
                        marginTop: 3,
                        lineHeight: 1.65,
                      }}
                    >
                      {issue.message}
                    </div>
                  </div>
                  {jumpable && (
                    <button
                      type="button"
                      style={jumpBtn}
                      onClick={() => handleJump(issue.unitIds[0])}
                      title="رفتن به یونیت در طرح"
                    >
                      {jumping === issue.unitIds[0] ? (
                        <Loader2 size={12} />
                      ) : (
                        <Crosshair size={12} />
                      )}
                      <span>یونیت</span>
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
          </>
        )}

        {activePanelTab === 'rules' && (
          <div style={body}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, padding: '8px 10px', borderRadius: 10, border: '1px solid var(--t-border)', background: 'var(--t-bg-panel)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', flex: 1 }}>
                <input
                  type="text"
                  value={newRuleTitle}
                  onChange={(e) => setNewRuleTitle(e.target.value)}
                  placeholder="عنوان قانون سفارشی جدید..."
                  style={{ flex: 1, minWidth: 140, padding: '4px 8px', borderRadius: 6, border: '1px solid var(--t-border)', fontSize: 11.5 }}
                />
                <select
                  value={newRuleMetric}
                  onChange={(e) => setNewRuleMetric(e.target.value)}
                  style={{ padding: '4px 6px', borderRadius: 6, border: '1px solid var(--t-border)', fontSize: 11 }}
                >
                  <option value="custom_unit_min_width_mm">حداقل عرض یونیت</option>
                  <option value="custom_unit_max_width_mm">حداکثر عرض یونیت</option>
                  <option value="custom_unit_min_depth_mm">حداقل عمق یونیت</option>
                  <option value="custom_unit_min_height_mm">حداقل ارتفاع یونیت</option>
                  <option value="custom_plinth_height_mm">ارتفاع پایه استاندارد</option>
                </select>
                <NumericInput
                  value={newRuleValue}
                  min={0}
                  max={3000}
                  step={10}
                  style={{ width: 66, padding: '4px 6px', fontSize: 11.5 }}
                  onChange={setNewRuleValue}
                />
                <button
                  type="button"
                  style={jumpBtn}
                  onClick={() => {
                    addProjectDesignRule?.({
                      titleFa: newRuleTitle.trim() || 'قانون سفارشی پروژه',
                      metric: newRuleMetric,
                      valueMm: newRuleValue,
                      severity: 'warning',
                    });
                    setNewRuleTitle('');
                  }}
                >
                  <Plus size={12} /> افزودن قانون
                </button>
              </div>
              <button
                type="button"
                style={jumpBtn}
                onClick={() => resetProjectDesignRules?.()}
                title="بازگردانی قوانین استاندارد ایران"
              >
                <RotateCcw size={12} /> پیش‌فرض ایران
              </button>
            </div>

            {designRules.map((rule) => (
              <div
                key={rule.id}
                style={{
                  border: '1px solid var(--t-border)',
                  borderRadius: 10,
                  padding: '8px 12px',
                  background: rule.enabled ? 'var(--t-bg-panel)' : 'transparent',
                  opacity: rule.enabled ? 1 : 0.55,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input
                      type="checkbox"
                      checked={rule.enabled}
                      onChange={() => toggleProjectDesignRule?.(rule.id)}
                    />
                    <strong style={{ fontSize: 12, color: 'var(--t-text)' }}>{rule.titleFa}</strong>
                  </div>
                  {rule.descriptionFa && (
                    <div style={{ fontSize: 10.5, color: 'var(--t-text-mute)', marginTop: 2 }}>
                      {rule.descriptionFa}
                    </div>
                  )}
                </div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <button
                    type="button"
                    style={jumpBtn}
                    onClick={() => updateProjectDesignRule?.(rule.id, { valueMm: Math.max(rule.minMm || 0, (rule.valueMm || 0) - (rule.stepMm || 10)) })}
                  >
                    -
                  </button>
                  <NumericInput
                    value={rule.valueMm}
                    min={rule.minMm || 0}
                    max={rule.maxMm || 5000}
                    step={rule.stepMm || 10}
                    style={{ width: 64, padding: '2px 5px', fontSize: 11, textAlign: 'center' }}
                    onChange={(val) => updateProjectDesignRule?.(rule.id, { valueMm: val })}
                  />
                  <button
                    type="button"
                    style={jumpBtn}
                    onClick={() => updateProjectDesignRule?.(rule.id, { valueMm: Math.min(rule.maxMm || 5000, (rule.valueMm || 0) + (rule.stepMm || 10)) })}
                  >
                    +
                  </button>
                  <button
                    type="button"
                    style={{ ...jumpBtn, color: '#ef4444' }}
                    onClick={() => removeProjectDesignRule?.(rule.id)}
                    title="حذف قانون"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* فوتر */}
        <div
          style={{
            padding: '8px 16px',
            borderTop: '1px solid var(--t-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            fontSize: 10.5,
            color: 'var(--t-text-faint)',
          }}
        >
          <span>
            {faNum(wallUnits.length)} یونیت · {faNum(orderList.length)} ردیف سفارش بررسی شد
          </span>
          <button type="button" onClick={onClose} style={closeBtn}>
            بستن
          </button>
        </div>
      </div>
    </div>
  );
}

const closeBtn = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 28,
  height: 28,
  borderRadius: 7,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-panel)',
  color: 'var(--t-text-mute)',
  cursor: 'pointer',
};
