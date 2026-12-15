import React, { useMemo, useState } from 'react';
import { X, Printer, Edit3, Save, Plus, Trash2, CheckCircle2 } from 'lucide-react';
import { useDoorStore } from '../store/useDoorStore';
import { buildPartCard, PART_CARD_COLORS } from '../utils/partCard';
import {
  EDGE_SIDES,
  EDGE_JOINT_TYPES,
  applyPartEdit,
  normalizeEdgesArray,
} from '../utils/partJointEngine';
import { STATION_COLORS } from '../utils/workflowGenerator';
import { NumericInput } from './NumericInput';

const THICKNESS_PRESETS = [3, 8, 16, 18, 25, 32, 36];

const FINISH_QUICK_OPTIONS = [
  { id: '', labelFa: 'ملامینه / بدون رنگ' },
  { id: 'finish_veneer_press', labelFa: 'پرس روکش چوب طبیعی' },
  { id: 'finish_vacuum', labelFa: 'وکیوم / ممبران' },
  { id: 'finish_polyurethane', labelFa: 'رنگ پلی‌اورتان' },
];

const PVC_OPTIONS = [
  { id: 'none', labelFa: 'ندارد' },
  { id: '1mm', labelFa: 'PVC ۱ میل' },
  { id: '2mm', labelFa: 'PVC ۲ میل' },
];

function extractEdgeBandMode(edges, side) {
  const list = normalizeEdgesArray(edges);
  const found = list.find((e) => String(e?.side || '').toUpperCase() === side);
  if (!found) return 'none';
  const lbl = String(found.bandLabel || '');
  if (Number(found.thickness) >= 2 || lbl.includes('۲') || lbl.includes('2')) return '2mm';
  return '1mm';
}

function setEdgeBandMode(edges, side, mode) {
  const list = normalizeEdgesArray(edges).filter((e) => String(e?.side || '').toUpperCase() !== side);
  if (mode === '1mm') {
    list.push({ side, bandLabel: 'PVC ۱میل', thickness: 1 });
  } else if (mode === '2mm') {
    list.push({ side, bandLabel: 'PVC ۲میل', thickness: 2 });
  }
  return list;
}

function resolveModalTarget(partCardKey, orderList) {
  if (!partCardKey) return null;
  if (typeof partCardKey === 'object') {
    const item = orderList.find((x) => x.id === partCardKey.orderItemId);
    if (item) {
      const parts = Array.isArray(item.parts) && item.parts.length ? item.parts : [item];
      const idx =
        typeof partCardKey.partIndex === 'number' && parts[partCardKey.partIndex]
          ? partCardKey.partIndex
          : parts.findIndex((p) => (p.id || p.name) === partCardKey.partKey || p.name === partCardKey.partKey);
      if (idx >= 0 && parts[idx]) {
        return {
          orderItemId: item.id,
          orderTitle: item.title || '',
          partIndex: idx,
          part: parts[idx],
          initialTab: partCardKey.tab || 'edit',
        };
      }
    }
  }
  const keyStr = typeof partCardKey === 'string' ? partCardKey : partCardKey.partKey;
  for (const item of orderList) {
    const parts = Array.isArray(item.parts) && item.parts.length ? item.parts : [item];
    const idx = parts.findIndex((p) => (p.id || p.name) === keyStr || p.name === keyStr);
    if (idx >= 0) {
      return {
        orderItemId: item.id,
        orderTitle: item.title || '',
        partIndex: idx,
        part: parts[idx],
        initialTab: 'card',
      };
    }
  }
  return null;
}

/**
 * مدال «ویرایشگر کامل قطعه چوب + کارت فنی»
 * - تب ۱: ویرایش ابعاد، ضخامت، متریال، پرداخت، ۴ ضلع نوار PVC + نوع اتصال لبه (فارسی‌بر ۴۵° / اورلپ / شیار / مینی‌فیکس) + عملیات CNC
 * - تب ۲: کارت فنی مهندسی و چاپ
 */
export function PartCardModal() {
  const { partCardKey, setPartCard, orderList, catalogs, updateOrderPart } = useDoorStore();
  const target = useMemo(() => resolveModalTarget(partCardKey, orderList), [partCardKey, orderList]);
  if (!target) return null;
  const targetSig = `${target.orderItemId}::${target.partIndex}::${target.initialTab}`;
  return (
    <PartCardModalInner
      key={targetSig}
      target={target}
      catalogs={catalogs}
      updateOrderPart={updateOrderPart}
      onClose={() => setPartCard(null)}
    />
  );
}

function PartCardModalInner({ target, catalogs, updateOrderPart, onClose }) {
  const [activeTab, setActiveTab] = useState(target.initialTab || 'edit');
  const [savedNotice, setSavedNotice] = useState(false);
  const [draft, setDraft] = useState(() => ({
    name: target.part.name || 'قطعه',
    length: Number(target.part.length ?? target.part.height ?? 400),
    width: Number(target.part.width ?? 300),
    thickness: Number(target.part.thickness ?? 18),
    count: Math.max(1, Number(target.part.count) || 1),
    materialId: target.part.materialId || 'white_16',
    finishId: target.part.finishId || '',
    requiresVeneerPress: Boolean(target.part.requiresVeneerPress),
    allowRotation: target.part.allowRotation !== false,
    edges: normalizeEdgesArray(target.part.edges),
    edgeJoints: target.part.edgeJoints ? { ...target.part.edgeJoints } : {},
    holes: Array.isArray(target.part.holes) ? target.part.holes.map((h) => ({ ...h })) : [],
    grooves: Array.isArray(target.part.grooves) ? target.part.grooves.map((g) => ({ ...g })) : [],
    pockets: Array.isArray(target.part.pockets) ? target.part.pockets.map((pk) => ({ ...pk })) : [],
    hasMiter45: Boolean(target.part.hasMiter45 || target.part.isMiter45),
    notes: target.part.notes || '',
  }));

  const previewPart = useMemo(() => {
    if (!draft) return target.part;
    return applyPartEdit(
      target.part,
      {
        ...draft,
        finishId: draft.finishId || null,
      },
      catalogs,
    );
  }, [target, draft, catalogs]);

  const material = catalogs.materials.find(
    (m) => m.id === previewPart.materialId || m.label === previewPart.material,
  );
  const card = buildPartCard(previewPart, material, catalogs);
  const close = onClose;

  const patchDraft = (patch) => {
    setSavedNotice(false);
    setDraft((prev) => ({ ...(prev || {}), ...patch }));
  };

  const handleEdgePvcChange = (side, mode) => {
    if (!draft) return;
    patchDraft({ edges: setEdgeBandMode(draft.edges, side, mode) });
  };

  const handleEdgeJointChange = (side, jointId) => {
    if (!draft) return;
    const nextJoints = { ...(draft.edgeJoints || {}), [side]: jointId };
    const nextEdges = jointId === 'miter_45' ? setEdgeBandMode(draft.edges, side, 'none') : draft.edges;
    const anyMiter = Object.values(nextJoints).includes('miter_45');
    patchDraft({
      edgeJoints: nextJoints,
      edges: nextEdges,
      hasMiter45: anyMiter,
    });
  };

  const addQuickCncOp = (kind) => {
    if (!draft) return;
    const L = Math.max(80, Number(draft.length) || 600);
    const W = Math.max(80, Number(draft.width) || 400);
    if (kind === 'hinge35') {
      const nextHoles = [
        ...(draft.holes || []),
        { id: `h35_${Date.now()}_1`, label: 'جای لولا ۳۵mm', x: 22.5, y: Math.min(100, Math.round(L * 0.2)), d: 35, depth: 12.5, fromSide: 'B' },
        { id: `h35_${Date.now()}_2`, label: 'جای لولا ۳۵mm', x: 22.5, y: Math.max(Math.round(L * 0.8), L - 100), d: 35, depth: 12.5, fromSide: 'B' },
      ];
      patchDraft({ holes: nextHoles });
    } else if (kind === 'cable60') {
      const nextHoles = [
        ...(draft.holes || []),
        { id: `h60_${Date.now()}`, label: 'سوراخ عبور سیم ۶۰mm', x: Math.round(W / 2), y: Math.min(90, Math.round(L * 0.2)), d: 60, depth: 'عبور', fromSide: 'F' },
      ];
      patchDraft({ holes: nextHoles });
    } else if (kind === 'led_groove') {
      const nextGrooves = [
        ...(draft.grooves || []),
        {
          id: `g_led_${Date.now()}`,
          label: 'شیار پشت / لاینر LED',
          type: 'GROOVE',
          face: 'BACK',
          path: [
            { x: 20, y: 20 },
            { x: Math.max(40, W - 20), y: 20 },
          ],
          width: 16,
          depth: 10,
        },
      ];
      patchDraft({ grooves: nextGrooves });
    } else if (kind === 'pocket') {
      const inset = Math.min(60, Math.round(Math.min(W, L) * 0.18));
      const nextPockets = [
        ...(draft.pockets || []),
        {
          id: `pk_${Date.now()}`,
          label: 'برش داخلی / فاق CNC',
          x: inset,
          y: inset,
          w: Math.max(40, W - inset * 2),
          h: Math.max(40, L - inset * 2),
          depth: Math.min(10, Number(draft.thickness) || 18),
        },
      ];
      patchDraft({ pockets: nextPockets });
    }
  };

  const handleSave = () => {
    if (!draft) return;
    updateOrderPart(target.orderItemId, target.partIndex, {
      ...draft,
      finishId: draft.finishId || null,
    });
    setSavedNotice(true);
  };

  const edgeJoints = previewPart.edgeJoints || {};
  const liveRoute = previewPart.productionRoute || [];

  // رسم بصری SVG زنده (PVC آبی + فارسی‌بر ۴۵° نارنجی با نشان 45° + نشان اورلپ + سوراخ‌ها + شیارها + پاکت)
  const renderLiveSvg = () => {
    const r = card.geo.rect;
    const strokeT = Math.max(8, Math.min(18, Math.min(r.w, r.h) * 0.03));
    const badgeFont = Math.max(12, Math.min(26, card.geo.margin * 0.44));

    const sideRect = (side, t) => ({
      T: { x: r.x, y: r.y, w: r.w, h: t },
      B: { x: r.x, y: r.y + r.h - t, w: r.w, h: t },
      L: { x: r.x, y: r.y, w: t, h: r.h },
      R: { x: r.x + r.w - t, y: r.y, w: t, h: r.h },
    }[side]);

    const sideMid = (side) => ({
      T: { x: r.x + r.w / 2, y: r.y + strokeT * 1.4 },
      B: { x: r.x + r.w / 2, y: r.y + r.h - strokeT * 0.6 },
      L: { x: r.x + strokeT * 1.5, y: r.y + r.h / 2 },
      R: { x: r.x + r.w - strokeT * 1.5, y: r.y + r.h / 2 },
    }[side]);

    return (
      <svg
        viewBox={card.geo.viewBox}
        style={{ width: '100%', maxHeight: 330, background: 'var(--t-bg-canvas)', borderRadius: 10 }}
      >
        {/* کانتور یا کادر قطعه */}
        {card.geo.contour ? (
          <polygon
            points={card.geo.contour.map((p) => `${p.x},${p.y}`).join(' ')}
            fill="rgba(148,163,184,0.12)"
            stroke={PART_CARD_COLORS.contour}
            strokeWidth={2}
          />
        ) : (
          <rect
            x={r.x}
            y={r.y}
            width={r.w}
            height={r.h}
            fill="rgba(148,163,184,0.12)"
            stroke={PART_CARD_COLORS.contour}
            strokeWidth={2}
          />
        )}

        {/* نوار PVC — ضلع‌های آبی */}
        {card.geo.edges.map((e, i) => {
          const s = sideRect(e.side, (e.width || 1) * 3.5);
          return s ? (
            <rect key={`b_${i}`} x={s.x} y={s.y} width={s.w} height={s.h} fill={PART_CARD_COLORS.band} opacity={0.8} />
          ) : null;
        })}

        {/* اتصالات لبه: فارسی‌بر ۴۵° نارنجی با خط‌چین دوتایی + بج 45° و اورلپ */}
        {['T', 'B', 'L', 'R'].map((side) => {
          const jt = edgeJoints[side];
          if (!jt || jt === 'butt') return null;
          const mid = sideMid(side);
          if (jt === 'miter_45') {
            const isHoriz = side === 'T' || side === 'B';
            const y1 = side === 'T' ? r.y + 3 : r.y + r.h - 3;
            const y2 = side === 'T' ? r.y + strokeT : r.y + r.h - strokeT;
            const x1 = side === 'L' ? r.x + 3 : r.x + r.w - 3;
            const x2 = side === 'L' ? r.x + strokeT : r.x + r.w - strokeT;
            return (
              <g key={`jt_${side}`}>
                {isHoriz ? (
                  <>
                    <line x1={r.x + 2} y1={y1} x2={r.x + r.w - 2} y2={y1} stroke="#f59e0b" strokeWidth={4} strokeDasharray="10 5" />
                    <line x1={r.x + 8} y1={y2} x2={r.x + r.w - 8} y2={y2} stroke="#fb923c" strokeWidth={2.5} strokeDasharray="6 4" />
                  </>
                ) : (
                  <>
                    <line x1={x1} y1={r.y + 2} x2={x1} y2={r.y + r.h - 2} stroke="#f59e0b" strokeWidth={4} strokeDasharray="10 5" />
                    <line x1={x2} y1={r.y + 8} x2={x2} y2={r.y + r.h - 8} stroke="#fb923c" strokeWidth={2.5} strokeDasharray="6 4" />
                  </>
                )}
                <text
                  x={mid.x}
                  y={mid.y}
                  fill="#fbbf24"
                  fontSize={badgeFont}
                  fontWeight="800"
                  textAnchor="middle"
                >
                  45°
                </text>
              </g>
            );
          }
          const jtColor = EDGE_JOINT_TYPES[jt]?.color || '#38bdf8';
          const jtTag =
            jt === 'overlap_over'
              ? 'روکار'
              : jt === 'overlap_under'
                ? 'زیرکار'
                : jt === 'dado_groove'
                  ? 'شیار'
                  : 'الیت';
          return (
            <text
              key={`jt_${side}`}
              x={mid.x}
              y={mid.y}
              fill={jtColor}
              fontSize={Math.max(10, badgeFont * 0.85)}
              fontWeight="700"
              textAnchor="middle"
            >
              {jtTag}
            </text>
          );
        })}

        {/* پاکت / برش داخلی */}
        {(previewPart.pockets || []).map((pk, idx) => (
          <rect
            key={`pk_${idx}`}
            x={r.x + (Number(pk.x) || 20)}
            y={r.y + (Number(pk.y) || 20)}
            width={Math.max(20, Number(pk.w) || 80)}
            height={Math.max(20, Number(pk.h) || 80)}
            fill="rgba(236,72,153,0.12)"
            stroke="#ec4899"
            strokeWidth={2}
            strokeDasharray="8 4"
          />
        ))}

        {/* شیارها */}
        {card.geo.grooves.map((g, i) => (
          <polyline
            key={`g${i}`}
            points={g.points.map((p) => `${p.x},${p.y}`).join(' ')}
            fill="none"
            stroke={PART_CARD_COLORS.groove}
            strokeWidth={Math.max(3, g.width || 4)}
            strokeDasharray="10 4"
            opacity={0.9}
          />
        ))}

        {/* سوراخ‌ها */}
        {card.geo.holes.map((h, i) => (
          <g key={`h${i}`}>
            <circle cx={h.x} cy={h.y} r={Math.max(3, h.r)} fill="none" stroke={PART_CARD_COLORS.hole} strokeWidth={2.2} />
            <circle cx={h.x} cy={h.y} r={2} fill={PART_CARD_COLORS.hole} />
          </g>
        ))}

        {/* اندازه‌گذاری */}
        <text
          x={card.geo.labels.W.x}
          y={card.geo.labels.W.y + 4}
          fill="var(--t-text-faint)"
          fontSize={card.geo.margin * 0.45}
          textAnchor="middle"
        >
          {card.geo.labels.W.text} mm
        </text>
        <text
          x={card.geo.labels.H.x}
          y={card.geo.labels.H.y}
          fill="var(--t-text-faint)"
          fontSize={card.geo.margin * 0.45}
          textAnchor="middle"
          transform={`rotate(-90 ${card.geo.labels.H.x} ${card.geo.labels.H.y})`}
        >
          {card.geo.labels.H.text} mm
        </text>
      </svg>
    );
  };

  return (
    <div style={overlay} onClick={close}>
      <div style={modal} onClick={(e) => e.stopPropagation()}>
        {/* هدر + ۲ تب */}
        <div style={header} className="no-print">
          <div>
            <h3 style={{ margin: 0, fontSize: 15, color: 'var(--t-text)' }}>
              ویرایشگر قطعه چوب و کارت فنی — {previewPart.name}
            </h3>
            <span style={{ fontSize: 11, color: 'var(--t-text-faint)' }}>{target.orderTitle}</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <div style={tabSwitch}>
              <button
                type="button"
                onClick={() => setActiveTab('edit')}
                style={{
                  ...tabBtn,
                  background: activeTab === 'edit' ? 'var(--t-accent)' : 'transparent',
                  color: activeTab === 'edit' ? '#fff' : 'var(--t-text-mute)',
                }}
              >
                <Edit3 size={13} />
                <span>ویرایش ابعاد، نوار، اتصال و CNC</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('card')}
                style={{
                  ...tabBtn,
                  background: activeTab === 'card' ? 'var(--t-accent)' : 'transparent',
                  color: activeTab === 'card' ? '#fff' : 'var(--t-text-mute)',
                }}
              >
                <Printer size={13} />
                <span>کارت فنی و چاپ</span>
              </button>
            </div>

            {activeTab === 'card' && (
              <button type="button" onClick={() => window.print()} style={primaryBtn}>
                <Printer size={14} /> چاپ کارت
              </button>
            )}
            <button type="button" onClick={close} style={iconBtn}><X size={16} /></button>
          </div>
        </div>

        {/* بدنه دو ستونه */}
        <div style={body}>
          {/* ستون ۱: پیش‌نمایش زنده SVG + راهنمای رنگ + مسیر کارگاهی زنده */}
          <div style={drawCol}>
            {renderLiveSvg()}

            <div style={legend}>
              <span style={legendItem}><i style={{ ...dot, background: PART_CARD_COLORS.band }} /> نوار PVC</span>
              <span style={legendItem}><i style={{ ...dot, background: '#f59e0b' }} /> فارسی‌بر ۴۵°</span>
              <span style={legendItem}><i style={{ ...dot, background: PART_CARD_COLORS.hole }} /> سوراخ</span>
              <span style={legendItem}><i style={{ ...dot, background: PART_CARD_COLORS.groove }} /> شیار CNC</span>
            </div>

            {/* مسیر زنده کارگاهی */}
            <div style={routeBox}>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--t-text-soft)', marginBottom: 6 }}>
                مسیر زنده تولید کارگاهی (خودکار):
              </div>
              <div style={routeRow}>
                {liveRoute.map((st, i) => {
                  const col = STATION_COLORS[st.category] || STATION_COLORS[st.id] || '#38bdf8';
                  return (
                    <React.Fragment key={`${st.id}_${i}`}>
                      {i > 0 && <span style={routeArrow}>←</span>}
                      <span style={{ ...routeChip, borderColor: col, color: col }}>
                        {st.code || st.title}
                      </span>
                    </React.Fragment>
                  );
                })}
              </div>
              {previewPart.cncReasons?.length > 0 && (
                <div style={{ marginTop: 6, fontSize: 10.5, color: '#c4b5fd' }}>
                  دلایل CNC: {previewPart.cncReasons.join(' • ')}
                </div>
              )}
            </div>
          </div>

          {/* ستون ۲: فرم ویرایش یا جدول کارت فنی */}
          <div style={specCol}>
            {activeTab === 'edit' && draft ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {/* نام و ابعاد */}
                <div style={fieldRow}>
                  <label style={fieldLabel}>نام قطعه</label>
                  <input
                    type="text"
                    value={draft.name}
                    onChange={(e) => patchDraft({ name: e.target.value })}
                    style={textInput}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 0.7fr', gap: 8 }}>
                  <div style={fieldRow}>
                    <label style={fieldLabel}>طول (mm)</label>
                    <NumericInput
                      min={10}
                      max={10000}
                      value={draft.length}
                      onChange={(val) => patchDraft({ length: val })}
                      style={numInput}
                    />
                  </div>
                  <div style={fieldRow}>
                    <label style={fieldLabel}>عرض (mm)</label>
                    <NumericInput
                      min={10}
                      max={5000}
                      value={draft.width}
                      onChange={(val) => patchDraft({ width: val })}
                      style={numInput}
                    />
                  </div>
                  <div style={fieldRow}>
                    <label style={fieldLabel}>تعداد</label>
                    <NumericInput
                      min={1}
                      max={500}
                      value={draft.count}
                      onChange={(val) => patchDraft({ count: val })}
                      style={numInput}
                    />
                  </div>
                </div>

                {/* ضخامت ورق */}
                <div style={fieldRow}>
                  <label style={fieldLabel}>ضخامت ورق (mm)</label>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {THICKNESS_PRESETS.map((thk) => (
                      <button
                        key={thk}
                        type="button"
                        onClick={() => patchDraft({ thickness: thk })}
                        style={{
                          ...chipBtn,
                          background: Number(draft.thickness) === thk ? 'var(--t-accent)' : 'var(--t-bg-deep)',
                          color: Number(draft.thickness) === thk ? '#fff' : 'var(--t-text-soft)',
                          borderColor: Number(draft.thickness) === thk ? 'var(--t-accent)' : 'var(--t-border-strong)',
                        }}
                      >
                        {thk}
                      </button>
                    ))}
                  </div>
                </div>

                {/* متریال و پرداخت */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <div style={fieldRow}>
                    <label style={fieldLabel}>متریال ورق</label>
                    <select
                      value={draft.materialId}
                      onChange={(e) => patchDraft({ materialId: e.target.value })}
                      style={selectInput}
                    >
                      {(catalogs?.materials || []).map((m) => (
                        <option key={m.id} value={m.id}>{m.label}</option>
                      ))}
                    </select>
                  </div>
                  <div style={fieldRow}>
                    <label style={fieldLabel}>پرداخت / پوشش سطح</label>
                    <select
                      value={draft.finishId}
                      onChange={(e) => {
                        const fid = e.target.value;
                        patchDraft({
                          finishId: fid,
                          requiresVeneerPress: fid === 'finish_veneer_press',
                        });
                      }}
                      style={selectInput}
                    >
                      {FINISH_QUICK_OPTIONS.map((f) => (
                        <option key={f.id || 'none'} value={f.id}>{f.labelFa}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--t-text-soft)', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={!draft.allowRotation}
                    onChange={(e) => patchDraft({ allowRotation: !e.target.checked })}
                  />
                  <span>قفل جهت رگه چوب (عدم چرخش در برش ورق)</span>
                </label>

                {/* ویرایشگر ۴ ضلع نوار PVC + نوع اتصال لبه */}
                <div style={sectionCard}>
                  <div style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--t-text)', marginBottom: 6 }}>
                    تنظیم ۴ ضلع (نوار PVC + اتصال لبه)
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    {EDGE_SIDES.map((s) => {
                      const jointVal = draft.edgeJoints?.[s.id] || 'butt';
                      const isMiter = jointVal === 'miter_45';
                      const pvcVal = isMiter ? 'none' : extractEdgeBandMode(draft.edges, s.id);
                      return (
                        <div key={s.id} style={edgeGridRow}>
                          <strong style={{ fontSize: 11, color: 'var(--t-text-soft)' }}>{s.labelFa}</strong>
                          <select
                            value={pvcVal}
                            disabled={isMiter}
                            onChange={(e) => handleEdgePvcChange(s.id, e.target.value)}
                            style={{ ...miniSelect, opacity: isMiter ? 0.5 : 1 }}
                            title={isMiter ? 'لبه فارسی‌بر ۴۵° چسب می‌خورد و نوار PVC ندارد' : 'انتخاب نوار PVC'}
                          >
                            {PVC_OPTIONS.map((o) => (
                              <option key={o.id} value={o.id}>{o.labelFa}</option>
                            ))}
                          </select>
                          <select
                            value={jointVal}
                            onChange={(e) => handleEdgeJointChange(s.id, e.target.value)}
                            style={{
                              ...miniSelect,
                              borderColor: isMiter ? '#f59e0b' : 'var(--t-border-strong)',
                              color: isMiter ? '#fbbf24' : 'var(--t-text-soft)',
                            }}
                          >
                            {Object.values(EDGE_JOINT_TYPES).map((jt) => (
                              <option key={jt.id} value={jt.id}>{jt.labelFa}</option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* افزودن سریع عملیات CNC روی قطعه */}
                <div style={sectionCard}>
                  <div style={{ fontSize: 11.5, fontWeight: 800, color: '#c4b5fd', marginBottom: 6 }}>
                    عملیات CNC روی همین قطعه
                  </div>
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 6 }}>
                    <button type="button" onClick={() => addQuickCncOp('hinge35')} style={cncAddBtn}>
                      <Plus size={11} /> سوراخ لولا ۳۵mm
                    </button>
                    <button type="button" onClick={() => addQuickCncOp('cable60')} style={cncAddBtn}>
                      <Plus size={11} /> عبور سیم ۶۰mm
                    </button>
                    <button type="button" onClick={() => addQuickCncOp('led_groove')} style={cncAddBtn}>
                      <Plus size={11} /> شیار پشت/LED
                    </button>
                    <button type="button" onClick={() => addQuickCncOp('pocket')} style={cncAddBtn}>
                      <Plus size={11} /> برش داخلی/فاق
                    </button>
                  </div>
                  {(draft.holes.length > 0 || draft.grooves.length > 0 || draft.pockets.length > 0) && (
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {draft.holes.map((h, i) => (
                        <span key={`ch_${i}`} style={opChip}>
                          <span>⌀{h.d} ({Math.round(h.x)},{Math.round(h.y)})</span>
                          <button
                            type="button"
                            onClick={() => patchDraft({ holes: draft.holes.filter((_, idx) => idx !== i) })}
                            style={opDelBtn}
                            title="حذف سوراخ"
                          >
                            <Trash2 size={10} />
                          </button>
                        </span>
                      ))}
                      {draft.grooves.map((g, i) => (
                        <span key={`cg_${i}`} style={{ ...opChip, borderColor: 'rgba(139,92,246,0.5)' }}>
                          <span>{g.label || `شیار ${g.width}×${g.depth}`}</span>
                          <button
                            type="button"
                            onClick={() => patchDraft({ grooves: draft.grooves.filter((_, idx) => idx !== i) })}
                            style={opDelBtn}
                            title="حذف شیار"
                          >
                            <Trash2 size={10} />
                          </button>
                        </span>
                      ))}
                      {draft.pockets.map((pk, i) => (
                        <span key={`cp_${i}`} style={{ ...opChip, borderColor: 'rgba(236,72,153,0.5)' }}>
                          <span>{pk.label || 'برش داخلی'}</span>
                          <button
                            type="button"
                            onClick={() => patchDraft({ pockets: draft.pockets.filter((_, idx) => idx !== i) })}
                            style={opDelBtn}
                            title="حذف پاکت"
                          >
                            <Trash2 size={10} />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* یادداشت فنی */}
                <div style={fieldRow}>
                  <label style={fieldLabel}>توضیحات فنی کارگاه</label>
                  <input
                    type="text"
                    value={draft.notes}
                    onChange={(e) => patchDraft({ notes: e.target.value })}
                    placeholder="مثلاً فارسی‌بر ۴۵° و چسب یا نکته برای اپراتور..."
                    style={textInput}
                  />
                </div>

                {/* دکمه ذخیره */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <button type="button" onClick={handleSave} style={{ ...primaryBtn, background: 'var(--t-success)', flex: 1, justifyContent: 'center' }}>
                    <Save size={14} />
                    <span>ذخیره تغییرات در سفارش و بروزرسانی مسیر کارگاه</span>
                  </button>
                </div>
                {savedNotice && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5, color: 'var(--t-success-light)', fontWeight: 700 }}>
                    <CheckCircle2 size={14} />
                    <span>تغییرات قطعه ذخیره شد و متراژ/قیمت و مسیر کارگاهی بروزرسانی گردید.</span>
                  </div>
                )}
              </div>
            ) : (
              <>
                <table style={specTable}>
                  <tbody>
                    {card.specs.map((s) => (
                      <tr key={s.label}>
                        <td style={specLabel}>{s.label}</td>
                        <td style={specValue}>{s.value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* پارامتر CNC */}
                <div style={cncBox}>
                  <div style={{ fontWeight: 700, fontSize: 12, color: '#a78bfa', marginBottom: 6 }}>
                    پارامترهای ماشین‌کاری CNC
                  </div>
                  <div style={cncRow}>ابزار برش: فریز {card.cnc.bitDiameter}mm</div>
                  <div style={cncRow}>عمق برش عبوری: {card.cnc.cutDepthMm}mm در {card.cnc.passes} پله</div>
                  <div style={cncRow}>تَب‌ها: {card.cnc.tabs} عدد — فاصله قطعات: {card.cnc.spacingMm}mm</div>
                  {card.cnc.holeOps.length > 0 && (
                    <div style={cncRow}>
                      سوراخ‌کاری: {card.cnc.holeOps.map((h) => `⌀${h.d} عمق ${h.depth}`).join('، ')}
                    </div>
                  )}
                  {card.cnc.grooveOps.length > 0 && (
                    <div style={cncRow}>
                      شیارها: {card.cnc.grooveOps.map((g) => `${g.width}×${g.depth} با فریز ${g.bitDiameter}`).join('، ')}
                    </div>
                  )}
                </div>

                {/* زنجیره تولید */}
                <div style={{ fontWeight: 700, fontSize: 12, color: 'var(--t-text-mute)', margin: '10px 0 6px' }}>
                  زنجیره تولید (Route)
                </div>
                <div style={routeRow}>
                  {card.route.map((st, i) => (
                    <React.Fragment key={st.stationId}>
                      {i > 0 && <span style={routeArrow}>←</span>}
                      <span style={{ ...routeChip, borderColor: st.color, color: st.color }}>
                        {st.label}
                      </span>
                    </React.Fragment>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── استایل‌ها ── */
const overlay = {
  position: 'fixed', inset: 0, background: 'rgba(2,6,23,0.78)', zIndex: 1150,
  display: 'flex', alignItems: 'center', justifyContent: 'center', direction: 'rtl',
  fontFamily: 'inherit', padding: 12,
};
const modal = {
  width: 'min(1040px, 96vw)', maxHeight: '92vh', background: 'var(--t-bg-modal)',
  border: '1px solid var(--t-border-strong)', borderRadius: 14, display: 'flex', flexDirection: 'column',
  boxShadow: '0 24px 64px rgba(0,0,0,0.55)', overflowY: 'auto',
};
const header = {
  display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10,
  padding: '12px 18px', borderBottom: '1px solid var(--t-border)',
};
const tabSwitch = {
  display: 'flex', gap: 3, padding: 3, borderRadius: 8,
  background: 'var(--t-bg-deep)', border: '1px solid var(--t-border)',
};
const tabBtn = {
  display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 10px',
  borderRadius: 6, border: 'none', fontSize: 11.5, fontWeight: 700, cursor: 'pointer',
};
const body = { display: 'grid', gridTemplateColumns: '1fr 1.2fr', gap: 16, padding: 16 };
const drawCol = { display: 'flex', flexDirection: 'column', gap: 10 };
const specCol = { display: 'flex', flexDirection: 'column', gap: 6 };
const legend = { display: 'flex', gap: 12, flexWrap: 'wrap' };
const legendItem = { display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, color: 'var(--t-text-mute)' };
const dot = { width: 10, height: 10, borderRadius: 3, display: 'inline-block' };
const routeBox = {
  background: 'var(--t-bg-deep)', border: '1px solid var(--t-border)', borderRadius: 10, padding: '10px 12px',
};
const fieldRow = { display: 'flex', flexDirection: 'column', gap: 4 };
const fieldLabel = { fontSize: 11, fontWeight: 700, color: 'var(--t-text-mute)' };
const textInput = {
  padding: '6px 9px', borderRadius: 7, border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-deep)', color: 'var(--t-text)', fontSize: 12,
};
const numInput = {
  ...textInput, fontFamily: 'monospace', direction: 'ltr', textAlign: 'center',
};
const selectInput = {
  padding: '6px 8px', borderRadius: 7, border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-deep)', color: 'var(--t-text)', fontSize: 11.5,
};
const miniSelect = {
  padding: '4px 6px', borderRadius: 6, border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-panel)', color: 'var(--t-text-soft)', fontSize: 11,
};
const chipBtn = {
  padding: '4px 9px', borderRadius: 6, border: '1px solid', fontSize: 11, fontWeight: 700, cursor: 'pointer',
};
const sectionCard = {
  background: 'var(--t-bg-deep)', border: '1px solid var(--t-border)', borderRadius: 9, padding: '9px 10px',
};
const edgeGridRow = {
  display: 'grid', gridTemplateColumns: '64px 0.85fr 1.25fr', gap: 6, alignItems: 'center',
};
const cncAddBtn = {
  display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 8px', borderRadius: 6,
  border: '1px solid rgba(139,92,246,0.4)', background: 'rgba(139,92,246,0.12)',
  color: '#c4b5fd', fontSize: 10.5, fontWeight: 700, cursor: 'pointer',
};
const opChip = {
  display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 7px', borderRadius: 999,
  border: '1px solid rgba(22,163,74,0.45)', background: 'rgba(255,255,255,0.04)',
  color: 'var(--t-text-soft)', fontSize: 10.5,
};
const opDelBtn = {
  background: 'transparent', border: 'none', color: '#f87171', cursor: 'pointer', padding: 0, display: 'flex',
};
const specTable = { width: '100%', borderCollapse: 'collapse', fontSize: 12 };
const specLabel = { color: 'var(--t-text-faint)', padding: '5px 8px', borderBottom: '1px solid var(--t-border-soft)', width: 110 };
const specValue = { color: 'var(--t-text-soft)', padding: '5px 8px', borderBottom: '1px solid var(--t-border-soft)' };
const cncBox = {
  background: '#17102b', border: '1px solid #2e1f52', borderRadius: 9,
  padding: 10, marginTop: 8, display: 'flex', flexDirection: 'column', gap: 3,
};
const cncRow = { fontSize: 11.5, color: 'var(--t-text-soft2)' };
const routeRow = { display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' };
const routeChip = {
  fontSize: 10.5, border: '1px solid', borderRadius: 999, padding: '3px 9px', fontWeight: 700,
};
const routeArrow = { color: 'var(--t-text-faint2)', fontSize: 12 };
const primaryBtn = {
  display: 'inline-flex', alignItems: 'center', gap: 6, background: 'var(--t-accent)', color: '#fff',
  border: 'none', borderRadius: 7, padding: '7px 14px', fontSize: 12, fontWeight: 700, cursor: 'pointer',
};
const iconBtn = {
  background: 'var(--t-border)', border: '1px solid var(--t-border-strong)', color: 'var(--t-text-soft2)',
  width: 30, height: 30, borderRadius: 6, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
};

export default PartCardModal;
