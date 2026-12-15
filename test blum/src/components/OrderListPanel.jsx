import React, { useMemo, useState } from 'react';
import { useDoorStore } from '../store/useDoorStore';
import { downloadOrderCSV } from '../utils/exportCsv';
import { computeOrderLifecycle } from '../utils/routingEngine';
import { getSyncHistory } from '../utils/kardoApiBridge';
import {
  FileSpreadsheet,
  Trash2,
  Package,
  FileText,
  CloudUpload,
  Edit3,
  ClipboardList,
  ChevronDown,
  ChevronLeft,
  ArrowLeft,
  Plus,
  Link2,
  Copy,
} from 'lucide-react';
import { UnitPhotoThumb } from './UnitPhotoThumb';
import { ShopDrawingModal } from './ShopDrawingModal';
import {
  EDGE_SIDES,
  REINFORCEMENT_PRESETS,
  createReinforcementPart,
} from '../utils/partJointEngine';

const STYLE_NAMES = {
  flat: 'مدرن ساده',
  shaker: 'شیکر / کلاف',
  double_frame: 'قاب دوبل CNC',
  arch: 'قوس‌دار (Arch)',
  glass: 'ویترینی شیشه‌خور',
  fluted: 'شیاردار / فلوت',
  inset_frame: 'قاب داخلی (Inset)',
  raised_panel: 'پنل برجسته کلاسیک',
  roman_vacuum: 'وکیوم رومی',
  minimal_vacuum: 'وکیوم مینیمال',
};

const MAT_NAMES = {
  solid: 'رنگ ساده / ملامینه',
  oak: 'بلوط طبیعی',
  walnut: 'گردو تیره',
  beech: 'راش طبیعی',
};

export function OrderListPanel({
  onOpenInvoice,
  onOpenKardoSync,
  onOpenProduction,
  onJumpToNesting,
  onEditOrderItem,
  embedded = false,
  orderListOverride = null,
}) {
  const {
    orderList: storeOrderList,
    catalogs,
    hardwareScope,
    nestingResult,
    cutPartsStatus,
    stationPartsStatus,
    removeFromOrder,
    clearOrder,
    setPartCard,
    addPartsToOrderItem,
    removePartFromOrderItem,
    duplicatePartInOrderItem,
    applyJointToOrderParts,
  } = useDoorStore();
  const orderList = Array.isArray(orderListOverride) ? orderListOverride : storeOrderList;
  const hideHardware = hardwareScope === 'NONE';
  const [shopDrawingItemId, setShopDrawingItemId] = useState(null);
  const [expandedUnitIds, setExpandedUnitIds] = useState(() => ({}));
  const [reinforceOpenId, setReinforceOpenId] = useState(null);
  const [jointOpenId, setJointOpenId] = useState(null);
  const [jointDraftByItem, setJointDraftByItem] = useState(() => ({}));
  const [jointFeedbackByItem, setJointFeedbackByItem] = useState(() => ({}));

  const toggleExpand = (id) => {
    setExpandedUnitIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const getJointDraft = (item) => {
    const existing = jointDraftByItem[item.id];
    const partsLen = item.parts?.length || 0;
    const defA = 0;
    const defB = partsLen > 1 ? 1 : 0;
    return {
      idxA: existing?.idxA !== undefined && existing.idxA < partsLen ? existing.idxA : defA,
      edgeA: existing?.edgeA || 'T',
      idxB: existing?.idxB !== undefined && existing.idxB < partsLen ? existing.idxB : defB,
      edgeB: existing?.edgeB || 'T',
    };
  };

  const setJointDraft = (itemId, patch) => {
    setJointDraftByItem((prev) => ({
      ...prev,
      [itemId]: { ...(prev[itemId] || {}), ...patch },
    }));
  };

  const handleAddReinforcement = (item, presetId) => {
    const newParts = createReinforcementPart(
      presetId,
      {
        unitWidth: item.width || 800,
        unitHeight: item.height || 850,
        unitDepth: item.depth || 560,
        thickness: item.thickness || 18,
        carcassMaterialId: item.materialId || 'white_16',
        doorMaterialId: item.doorMaterialId || item.materialId || 'oak_18',
      },
      catalogs,
    );
    addPartsToOrderItem(item.id, newParts);
    setReinforceOpenId(null);
    setJointFeedbackByItem((prev) => ({
      ...prev,
      [item.id]: `${newParts.length} قطعه تقویتی به «${item.title}» اضافه شد.`,
    }));
  };

  const handleApplyJoint = (item, jointType) => {
    const d = getJointDraft(item);
    const res = applyJointToOrderParts(item.id, {
      partKeyA: d.idxA,
      edgeA: d.edgeA,
      partKeyB: d.idxB,
      edgeB: d.edgeB,
      jointType,
    });
    if (res?.summaryFa) {
      setJointFeedbackByItem((prev) => ({
        ...prev,
        [item.id]: `${res.summaryFa}${res.deltaNoteFa ? ` — ${res.deltaNoteFa}` : ''}`,
      }));
    }
  };

  const lifecycle = useMemo(
    () =>
      computeOrderLifecycle({
        orderList,
        nestingResult,
        cutPartsStatus,
        stationPartsStatus,
        catalogs,
        hasSyncedToErp: getSyncHistory().length > 0,
      }),
    [orderList, nestingResult, cutPartsStatus, stationPartsStatus, catalogs],
  );

  const unitStatusMap = useMemo(
    () => new Map(lifecycle.unitStatuses.map((u) => [u.orderItemId, u])),
    [lifecycle.unitStatuses],
  );

  const totalDoors = orderList.reduce((sum, item) => sum + (item.quantity || 1), 0);
  const totalArea = orderList.reduce((sum, item) => sum + (item.totalArea || 0), 0);
  const totalHinges = orderList.reduce((sum, item) => sum + (item.totalHinges || 0), 0);
  const totalPrice = orderList.reduce((sum, item) => sum + (item.totalPrice || 0), 0);

  const handleNextStepClick = () => {
    const key = lifecycle.nextAction?.actionKey;
    if (key === 'goto_nesting' && onJumpToNesting) {
      onJumpToNesting();
    } else if (key === 'open_kardo_sync' && onOpenKardoSync) {
      onOpenKardoSync();
    } else if (onOpenProduction) {
      onOpenProduction();
    }
  };

  return (
    <div
      style={{
        ...panelContainerStyle,
        ...(embedded ? { width: '100%', minWidth: 0, borderRight: 'none' } : {}),
      }}
    >
      {/* هدر پنل */}
      <div style={headerStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Package size={18} color="var(--t-warning-light)" />
          <h4 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>سبد سفارش و مراحل</h4>
        </div>
        {orderList.length > 0 && (
          <button onClick={clearOrder} title="حذف تمام ردیف‌ها" style={clearBtnStyle}>
            <Trash2 size={13} />
            <span>پاک کردن</span>
          </button>
        )}
      </div>

      {/* خلاصه کل آمار در بالای لیست */}
      <div
        style={{
          ...statsBoxStyle,
          gridTemplateColumns: hideHardware ? 'repeat(2, 1fr)' : 'repeat(3, 1fr)',
        }}
      >
        <div style={statItemStyle}>
          <span style={statLabelStyle}>یونیت / گروه</span>
          <strong style={statValStyle}>{totalDoors} عدد</strong>
        </div>
        <div style={statItemStyle}>
          <span style={statLabelStyle}>متراژ ورق</span>
          <strong style={statValStyle}>{totalArea.toFixed(2)} m²</strong>
        </div>
        {!hideHardware && (
          <div style={statItemStyle}>
            <span style={statLabelStyle}>کل لولا</span>
            <strong style={statValStyle}>{totalHinges} عدد</strong>
          </div>
        )}
      </div>

      {/* کارت هوشمند «مرحله بعدی شما» + استپر ۵ مرحله‌ای */}
      {orderList.length > 0 && lifecycle.nextAction && (
        <div style={nextStepBoxStyle}>
          <div style={{ display: 'flex', gap: 3, marginBottom: 7 }}>
            {lifecycle.stages.map((st) => (
              <div
                key={st.id}
                title={`${st.label} (${st.percent}%)`}
                style={{
                  flex: 1,
                  height: 5,
                  borderRadius: 999,
                  background: st.done
                    ? 'var(--t-success)'
                    : st.active
                      ? 'var(--t-accent-light)'
                      : 'var(--t-border-strong)',
                }}
              />
            ))}
          </div>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--t-accent-light)', marginBottom: 3 }}>
            {lifecycle.nextAction.title}
          </div>
          <div style={{ fontSize: 10.5, color: 'var(--t-text-mute)', lineHeight: 1.45, marginBottom: 7 }}>
            {lifecycle.nextAction.detail}
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" onClick={handleNextStepClick} style={nextStepActionBtn}>
              <span>{lifecycle.nextAction.actionLabel}</span>
              <ArrowLeft size={12} />
            </button>
            {onOpenProduction && (
              <button
                type="button"
                onClick={onOpenProduction}
                style={{
                  ...nextStepActionBtn,
                  background: 'var(--t-bg-panel)',
                  color: 'var(--t-text-soft)',
                  border: '1px solid var(--t-border-strong)',
                  flex: '0 0 auto',
                }}
                title="مشاهده بورد کامل ایستگاه‌های کارگاه"
              >
                <ClipboardList size={12} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* لیست درختی یونیت‌ها و قطعات */}
      <div style={listScrollStyle}>
        {orderList.length === 0 ? (
          <div style={emptyBoxStyle}>
            <Package size={36} color="var(--t-text-faint2)" style={{ marginBottom: 12 }} />
            <p style={{ margin: '0 0 6px', fontWeight: 600, color: 'var(--t-text-mute)' }}>
              لیست سفارش هنوز خالی است
            </p>
            <span style={{ fontSize: 12, color: 'var(--t-text-faint)', textAlign: 'center', lineHeight: 1.6 }}>
              از تب طراحی آشپزخانه یا ورود نقشه (اتوکد DXF / 3ds Max)، یونیت‌ها را ثبت کنید تا مرحله‌بندی کارگاه فعال شود.
            </span>
          </div>
        ) : (
          orderList.map((item, idx) => {
            const isUnitTemplate = item.itemType === 'unit_template';
            const effectiveDoorCode =
              item.doorModelCode || item.parts?.find((p) => p?.doorModelCode)?.doorModelCode || '';
            const effectiveRalCode =
              item.ralCode || item.parts?.find((p) => p?.ralCode)?.ralCode || '';
            const effectiveColor =
              item.color || item.parts?.find((p) => p?.color)?.color || '';
            const displayTitle =
              isUnitTemplate ||
              item.itemType === 'quick_entry' ||
              item.itemType === 'imported' ||
              (effectiveDoorCode && item.title)
                ? item.title
                : `${item.itemType === 'cabinet' ? 'یونیت کابینت' : 'درب تک'} (${STYLE_NAMES[item.style] || item.style})`;

            const uStat = unitStatusMap.get(item.id);
            const isExpanded = Boolean(expandedUnitIds[item.id]);
            const hasChildParts = Array.isArray(item.parts) && item.parts.length > 0;

            return (
              <div key={item.id} style={itemCardStyle}>
                <div style={itemTopRow}>
                  <div
                    onClick={() => hasChildParts && toggleExpand(item.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      minWidth: 0,
                      cursor: hasChildParts ? 'pointer' : 'default',
                    }}
                  >
                    {hasChildParts &&
                      (isExpanded ? (
                        <ChevronDown size={13} color="var(--t-accent-light)" />
                      ) : (
                        <ChevronLeft size={13} color="var(--t-text-faint)" />
                      ))}
                    <UnitPhotoThumb
                      unitType={item.unitType || (item.itemType === 'cabinet' ? 'base_standard' : 'wall_standard')}
                      templateId={item.templateId}
                      width={38}
                      height={30}
                      radius={5}
                      alt={displayTitle}
                    />
                    <span style={badgeIdxStyle}>{idx + 1}</span>
                    <strong
                      style={{
                        fontSize: 11.5,
                        color: 'var(--t-text)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {displayTitle}
                    </strong>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <button
                      onClick={() => setShopDrawingItemId(item.id)}
                      title="نقشهٔ کارگاهی قابل چاپ"
                      style={{ ...editRowBtnStyle, color: '#818cf8', borderColor: 'rgba(99,102,241,0.4)' }}
                    >
                      <FileText size={12} />
                    </button>
                    {isUnitTemplate && onEditOrderItem && (
                      <button
                        onClick={() => onEditOrderItem(item)}
                        title="ویرایش جزئیات این یونیت و بازمحاسبه قطعات"
                        style={editRowBtnStyle}
                      >
                        <Edit3 size={12} />
                      </button>
                    )}
                    <button
                      onClick={() => removeFromOrder(item.id)}
                      title="حذف این ردیف"
                      style={removeRowBtnStyle}
                    >
                      ✕
                    </button>
                  </div>
                </div>

                {/* بج مرحله فعلی این یونیت */}
                {uStat && (
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 6,
                      padding: '3px 7px',
                      borderRadius: 5,
                      background: uStat.isCompleted
                        ? 'rgba(22,163,74,0.14)'
                        : uStat.isReadyForAssembly
                          ? 'rgba(245,158,11,0.15)'
                          : 'rgba(2,132,199,0.12)',
                      fontSize: 10.5,
                    }}
                  >
                    <span
                      style={{
                        fontWeight: 700,
                        color: uStat.isCompleted
                          ? 'var(--t-success-light)'
                          : uStat.isReadyForAssembly
                            ? '#fbbf24'
                            : 'var(--t-accent-light)',
                      }}
                    >
                      {uStat.nextStationLabel}
                    </span>
                    <span style={{ color: 'var(--t-text-faint)' }}>{uStat.percent}٪</span>
                  </div>
                )}

                {(effectiveDoorCode || effectiveRalCode) && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap', marginBottom: 6 }}>
                    {effectiveDoorCode && (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          padding: '2px 6px',
                          borderRadius: 5,
                          background: 'rgba(14, 165, 233, 0.14)',
                          border: '1px solid rgba(56, 189, 248, 0.4)',
                          color: 'var(--t-accent-light)',
                          fontSize: 10,
                          fontWeight: 700,
                        }}
                      >
                        <span>طرح:</span>
                        <bdi dir="ltr">{effectiveDoorCode}</bdi>
                      </span>
                    )}
                    {effectiveRalCode && (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          padding: '2px 6px',
                          borderRadius: 5,
                          background: 'rgba(255, 255, 255, 0.06)',
                          border: '1px solid var(--t-border-strong)',
                          color: 'var(--t-text-soft)',
                          fontSize: 10,
                          fontWeight: 700,
                        }}
                      >
                        {effectiveColor ? (
                          <span
                            style={{
                              width: 9,
                              height: 9,
                              borderRadius: '50%',
                              background: effectiveColor,
                              border: '1px solid rgba(255,255,255,0.35)',
                              display: 'inline-block',
                            }}
                          />
                        ) : null}
                        <span>رنگ:</span>
                        <bdi dir="ltr">{effectiveRalCode}</bdi>
                      </span>
                    )}
                  </div>
                )}

                <div style={itemDetailRow}>
                  <span>
                    ابعاد: {item.width} × {item.height}
                    {item.depth ? ` × ${item.depth}` : ''} mm
                  </span>
                  <span>
                    تعداد: <strong>{item.quantity}</strong>
                  </span>
                </div>

                <div style={itemDetailRow}>
                  <span>
                    {hasChildParts
                      ? `${item.parts.length} ردیف ریزقطعه`
                      : MAT_NAMES[item.materialType] || item.materialType}
                  </span>
                  <span>متراژ: {(item.totalArea || 0).toFixed(2)} m²</span>
                </div>

                {/* بازشدن درخت ریزقطعات داخل همین یونیت + نوار ابزار قید/تقویت و اتصال دو قطعه */}
                {isExpanded && hasChildParts && (
                  <div
                    style={{
                      margin: '6px 0',
                      padding: '7px 8px',
                      background: 'var(--t-bg-deep)',
                      borderRadius: 7,
                      border: '1px solid var(--t-border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    {/* ۱. نوار ابزار افزودن قید/قطعه تقویتی + اتصال دو قطعه */}
                    <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => {
                          setReinforceOpenId((v) => (v === item.id ? null : item.id));
                          setJointOpenId(null);
                        }}
                        style={{
                          ...miniToolBtn,
                          borderColor: reinforceOpenId === item.id ? '#10b981' : 'rgba(16,185,129,0.4)',
                          background: reinforceOpenId === item.id ? 'rgba(16,185,129,0.22)' : 'rgba(16,185,129,0.1)',
                          color: '#34d399',
                        }}
                      >
                        <Plus size={11} />
                        <span>افزودن قید / پایه ۴۵°</span>
                      </button>

                      {item.parts.length >= 2 && (
                        <button
                          type="button"
                          onClick={() => {
                            setJointOpenId((v) => (v === item.id ? null : item.id));
                            setReinforceOpenId(null);
                          }}
                          style={{
                            ...miniToolBtn,
                            borderColor: jointOpenId === item.id ? '#f59e0b' : 'rgba(245,158,11,0.4)',
                            background: jointOpenId === item.id ? 'rgba(245,158,11,0.22)' : 'rgba(245,158,11,0.1)',
                            color: '#fbbf24',
                          }}
                        >
                          <Link2 size={11} />
                          <span>اتصال دو قطعه (۴۵° / اورلپ)</span>
                        </button>
                      )}
                    </div>

                    {/* منوی تک‌کلیکی قطعات تقویتی و پایه‌های فارسی‌بر */}
                    {reinforceOpenId === item.id && (
                      <div style={subToolPanel}>
                        <div style={{ fontSize: 10, fontWeight: 700, color: '#34d399', marginBottom: 4 }}>
                          افزودن سریع قید، تقویتی یا پایه فارسی‌بر ۴۵°:
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                          {REINFORCEMENT_PRESETS.map((pr) => (
                            <button
                              key={pr.id}
                              type="button"
                              onClick={() => handleAddReinforcement(item, pr.id)}
                              title={pr.description}
                              style={presetChipBtn}
                            >
                              + {pr.shortFa}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* پنل اتصال دو قطعه (فارسی‌بر ۴۵° / اورلپ / شیار CNC / مینی‌فیکس) */}
                    {jointOpenId === item.id && item.parts.length >= 2 && (() => {
                      const jd = getJointDraft(item);
                      return (
                        <div style={{ ...subToolPanel, borderColor: 'rgba(245,158,11,0.35)' }}>
                          <div style={{ fontSize: 10, fontWeight: 700, color: '#fbbf24', marginBottom: 5 }}>
                            انتخاب دو قطعه و لبه‌های اتصال:
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 68px', gap: 4, marginBottom: 4 }}>
                            <select
                              value={jd.idxA}
                              onChange={(e) => setJointDraft(item.id, { idxA: Number(e.target.value) })}
                              style={miniSelectStyle}
                            >
                              {item.parts.map((p, i) => (
                                <option key={`a_${i}`} value={i}>قطعه ۱: {p.name}</option>
                              ))}
                            </select>
                            <select
                              value={jd.edgeA}
                              onChange={(e) => setJointDraft(item.id, { edgeA: e.target.value })}
                              style={miniSelectStyle}
                            >
                              {EDGE_SIDES.map((s) => (
                                <option key={s.id} value={s.id}>{s.shortFa}</option>
                              ))}
                            </select>
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 68px', gap: 4, marginBottom: 6 }}>
                            <select
                              value={jd.idxB}
                              onChange={(e) => setJointDraft(item.id, { idxB: Number(e.target.value) })}
                              style={miniSelectStyle}
                            >
                              {item.parts.map((p, i) => (
                                <option key={`b_${i}`} value={i}>قطعه ۲: {p.name}</option>
                              ))}
                            </select>
                            <select
                              value={jd.edgeB}
                              onChange={(e) => setJointDraft(item.id, { edgeB: e.target.value })}
                              style={miniSelectStyle}
                            >
                              {EDGE_SIDES.map((s) => (
                                <option key={s.id} value={s.id}>{s.shortFa}</option>
                              ))}
                            </select>
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                            <button type="button" onClick={() => handleApplyJoint(item, 'miter_45')} style={{ ...jointActionBtn, borderColor: '#f59e0b', color: '#fbbf24' }}>
                              فارسی‌بر ۴۵° و چسب
                            </button>
                            <button type="button" onClick={() => handleApplyJoint(item, 'overlap_a_over_b')} style={{ ...jointActionBtn, borderColor: '#38bdf8', color: '#7dd3fc' }}>
                              اورلپ اولی روی دومی
                            </button>
                            <button type="button" onClick={() => handleApplyJoint(item, 'overlap_b_over_a')} style={{ ...jointActionBtn, borderColor: '#a78bfa', color: '#c4b5fd' }}>
                              اورلپ دومی روی اولی
                            </button>
                            <button type="button" onClick={() => handleApplyJoint(item, 'dado_groove')} style={{ ...jointActionBtn, borderColor: '#8b5cf6', color: '#c4b5fd' }}>
                              شیار CNC
                            </button>
                            <button type="button" onClick={() => handleApplyJoint(item, 'minifix_dowel')} style={{ ...jointActionBtn, borderColor: '#10b981', color: '#34d399' }}>
                              مینی‌فیکس
                            </button>
                          </div>
                        </div>
                      );
                    })()}

                    {jointFeedbackByItem[item.id] && (
                      <div style={{ fontSize: 10, color: '#34d399', background: 'rgba(16,185,129,0.1)', padding: '4px 6px', borderRadius: 5, lineHeight: 1.45 }}>
                        ✓ {jointFeedbackByItem[item.id]}
                      </div>
                    )}

                    {/* لیست ریزقطعات با دکمه ویرایش، کپی، حذف و بج‌های اتصال */}
                    {item.parts.map((pt, pIdx) => {
                      const cleanName = String(pt.name || '').replace(`${item.title} — `, '');
                      const jVals = pt.edgeJoints ? Object.values(pt.edgeJoints) : [];
                      const hasMiter = Boolean(pt.hasMiter45 || pt.isMiter45 || jVals.includes('miter_45'));
                      const hasOver = jVals.includes('overlap_over');
                      const hasUnder = jVals.includes('overlap_under');
                      const hasDado = jVals.includes('dado_groove');
                      const hasMinifix = jVals.includes('minifix_dowel');
                      const deductMm = Number(pt.overlapDeductedMm) || 0;

                      return (
                        <div
                          key={`${item.id}_pt_${pIdx}`}
                          style={partRowCard}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 10.5, fontWeight: 600, color: 'var(--t-text-soft)' }}>
                              • {cleanName} {pt.count > 1 ? `(×${pt.count})` : ''}
                            </span>
                            <span style={{ color: 'var(--t-text-faint)', fontFamily: 'monospace', fontSize: 10, flexShrink: 0 }} dir="ltr">
                              {Math.round(pt.length || 0)}×{Math.round(pt.width || 0)}×{pt.thickness || 18}
                            </span>
                          </div>

                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                            {/* بج‌های نوع اتصال */}
                            <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                              {hasMiter && <span style={{ ...jointPill, borderColor: '#f59e0b', color: '#fbbf24' }}>45° فارسی‌بر</span>}
                              {hasOver && <span style={{ ...jointPill, borderColor: '#38bdf8', color: '#7dd3fc' }}>اورلپ روکار</span>}
                              {hasUnder && (
                                <span style={{ ...jointPill, borderColor: '#a78bfa', color: '#c4b5fd' }}>
                                  زیرکار{deductMm > 0 ? ` -${deductMm}mm` : ''}
                                </span>
                              )}
                              {hasDado && <span style={{ ...jointPill, borderColor: '#8b5cf6', color: '#c4b5fd' }}>شیار CNC</span>}
                              {hasMinifix && <span style={{ ...jointPill, borderColor: '#10b981', color: '#34d399' }}>مینی‌فیکس</span>}
                            </div>

                            {/* اکشن‌های هر قطعه: ویرایش، کپی، حذف */}
                            <div style={{ display: 'flex', alignItems: 'center', gap: 3, marginRight: 'auto' }}>
                              <button
                                type="button"
                                onClick={() =>
                                  setPartCard({
                                    orderItemId: item.id,
                                    partIndex: pIdx,
                                    partKey: pt.id || pt.name,
                                    tab: 'edit',
                                  })
                                }
                                style={partActionEditBtn}
                                title="ویرایش ابعاد، نوار PVC، اتصال ۴۵° و CNC این قطعه"
                              >
                                <Edit3 size={10} />
                                <span>ویرایش</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => duplicatePartInOrderItem(item.id, pIdx)}
                                style={partActionIconBtn}
                                title="کپی کردن این قطعه"
                              >
                                <Copy size={10} />
                              </button>
                              <button
                                type="button"
                                onClick={() => removePartFromOrderItem(item.id, pIdx)}
                                style={{ ...partActionIconBtn, color: '#f87171' }}
                                title="حذف این قطعه"
                              >
                                <Trash2 size={10} />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div style={itemBottomRow}>
                  {hideHardware ? (
                    <span style={{ fontSize: 11, color: 'var(--t-text-mute)' }}>
                      {item.totalDrawers > 0 ? `کشو: ${item.totalDrawers}` : 'بدون یراق کارگاهی'}
                    </span>
                  ) : (
                    <span style={{ fontSize: 11, color: 'var(--t-text-mute)' }}>
                      لولا: {item.totalHinges || 0} | کشو: {item.totalDrawers || 0}
                    </span>
                  )}
                  <strong style={{ fontSize: 12.5, color: 'var(--t-accent-light)' }}>
                    {(item.totalPrice || 0).toLocaleString('fa-IR')} ت
                  </strong>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* جمع نهایی و دکمه‌ها */}
      <div style={footerStyle}>
        <div style={totalPriceRowStyle}>
          <span style={{ color: 'var(--t-text-mute)', fontSize: 13 }}>مبلغ کل پروژه:</span>
          <strong style={{ color: 'var(--t-success-light)', fontSize: 16 }}>
            {totalPrice.toLocaleString('fa-IR')} تومان
          </strong>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          {onOpenProduction && (
            <button
              onClick={onOpenProduction}
              disabled={orderList.length === 0}
              style={{
                ...excelBtnStyle,
                background: '#0d9488',
                opacity: orderList.length === 0 ? 0.5 : 1,
                cursor: orderList.length === 0 ? 'not-allowed' : 'pointer',
              }}
            >
              <ClipboardList size={15} />
              <span>بورد مراحل تولید و ایستگاه‌ها</span>
            </button>
          )}

          <button
            onClick={onOpenInvoice}
            disabled={orderList.length === 0}
            style={{
              ...excelBtnStyle,
              background: 'var(--t-accent)',
              opacity: orderList.length === 0 ? 0.5 : 1,
              cursor: orderList.length === 0 ? 'not-allowed' : 'pointer',
            }}
          >
            <FileText size={15} />
            <span>چاپ فاکتور رسمی / شناسنامه</span>
          </button>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={() => downloadOrderCSV(orderList)}
              disabled={orderList.length === 0}
              style={{
                ...excelBtnStyle,
                flex: 1,
                opacity: orderList.length === 0 ? 0.5 : 1,
                cursor: orderList.length === 0 ? 'not-allowed' : 'pointer',
              }}
            >
              <FileSpreadsheet size={15} />
              <span>CSV اکسل</span>
            </button>

            <button
              onClick={async () => {
                const { downloadProjectWorkbook } = await import('../io/excelExport');
                downloadProjectWorkbook(orderList, null, catalogs);
              }}
              disabled={orderList.length === 0}
              style={{
                ...excelBtnStyle,
                flex: 1,
                background: '#b45309',
                opacity: orderList.length === 0 ? 0.5 : 1,
                cursor: orderList.length === 0 ? 'not-allowed' : 'pointer',
              }}
              title="دانلود کتاب کار چندشیتی Excel (.xlsx)"
            >
              <FileSpreadsheet size={15} />
              <span>اکسل (.xlsx)</span>
            </button>
          </div>

          {onOpenKardoSync && (
            <button
              onClick={onOpenKardoSync}
              disabled={orderList.length === 0}
              style={{
                ...excelBtnStyle,
                background: '#4338ca',
                opacity: orderList.length === 0 ? 0.5 : 1,
                cursor: orderList.length === 0 ? 'not-allowed' : 'pointer',
              }}
              title="ارسال این سفارش به سامانه کاردو ERP (پورت ۳۰۰۰)"
            >
              <CloudUpload size={16} />
              <span>ارسال و مرحله‌بندی در کاردو ERP</span>
            </button>
          )}
        </div>
      </div>

      {/* مدال نقشهٔ کارگاهی */}
      {shopDrawingItemId && (
        <ShopDrawingModal orderItemId={shopDrawingItemId} onClose={() => setShopDrawingItemId(null)} />
      )}
    </div>
  );
}

const panelContainerStyle = {
  width: 330,
  minWidth: 330,
  height: '100%',
  background: 'var(--t-bg-panel)',
  borderRight: '1px solid var(--t-border)',
  display: 'flex',
  flexDirection: 'column',
  color: 'var(--t-text)',
  direction: 'rtl',
  overflow: 'hidden',
};

const headerStyle = {
  padding: '14px 16px',
  borderBottom: '1px solid var(--t-border)',
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
};

const clearBtnStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: 4,
  padding: '5px 8px',
  fontSize: 11,
  background: 'rgba(239, 68, 68, 0.12)',
  color: 'var(--t-danger-light)',
  border: '1px solid rgba(239, 68, 68, 0.25)',
  borderRadius: 6,
  cursor: 'pointer',
};

const statsBoxStyle = {
  display: 'grid',
  gridTemplateColumns: '1fr 1fr 1fr',
  gap: 6,
  padding: '10px 14px',
  background: 'var(--t-bg-deep)',
  borderBottom: '1px solid var(--t-border)',
};

const statItemStyle = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  background: 'var(--t-bg-panel)',
  padding: '7px 4px',
  borderRadius: 8,
  border: '1px solid var(--t-border)',
};

const statLabelStyle = { fontSize: 10, color: 'var(--t-text-faint)', marginBottom: 3 };
const statValStyle = { fontSize: 12.5, color: 'var(--t-text)' };

const nextStepBoxStyle = {
  margin: '8px 12px 0',
  padding: '9px 11px',
  background: 'rgba(2, 132, 199, 0.1)',
  border: '1px solid rgba(56, 189, 248, 0.35)',
  borderRadius: 9,
};

const nextStepActionBtn = {
  flex: 1,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 5,
  padding: '6px 10px',
  borderRadius: 6,
  border: 'none',
  background: 'var(--t-accent)',
  color: '#fff',
  fontSize: 11,
  fontWeight: 700,
  cursor: 'pointer',
};

const listScrollStyle = {
  flex: 1,
  overflowY: 'auto',
  padding: 12,
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
};

const emptyBoxStyle = {
  flex: 1,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  padding: '32px 16px',
  opacity: 0.8,
};

const itemCardStyle = {
  background: 'var(--t-bg-row)',
  border: '1px solid var(--t-border)',
  borderRadius: 10,
  padding: '10px 12px',
  transition: 'border-color 0.2s',
};

const itemTopRow = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  marginBottom: 7,
};

const badgeIdxStyle = {
  width: 20,
  height: 20,
  borderRadius: 5,
  background: 'var(--t-accent)',
  color: '#fff',
  fontSize: 11,
  fontWeight: 700,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  flexShrink: 0,
};

const removeRowBtnStyle = {
  background: 'transparent',
  border: 'none',
  color: 'var(--t-text-faint)',
  cursor: 'pointer',
  fontSize: 13,
  padding: '2px 5px',
  borderRadius: 4,
};

const editRowBtnStyle = {
  background: 'rgba(56, 189, 248, 0.12)',
  border: '1px solid rgba(56, 189, 248, 0.3)',
  color: 'var(--t-accent-light)',
  cursor: 'pointer',
  padding: '3px 6px',
  borderRadius: 5,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
};

const itemDetailRow = {
  display: 'flex',
  justifyContent: 'space-between',
  fontSize: 11,
  color: 'var(--t-text-soft2)',
  marginBottom: 4,
};

const itemBottomRow = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  marginTop: 7,
  paddingTop: 7,
  borderTop: '1px dashed var(--t-border)',
};

const footerStyle = {
  padding: '12px 14px',
  borderTop: '1px solid var(--t-border)',
  background: 'var(--t-bg-deep)',
};

const totalPriceRowStyle = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  marginBottom: 10,
};

const excelBtnStyle = {
  width: '100%',
  padding: '9px 12px',
  borderRadius: 8,
  border: 'none',
  background: 'var(--t-success)',
  color: '#fff',
  fontSize: 12.5,
  fontWeight: 700,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 7,
};

const miniToolBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '4px 7px',
  borderRadius: 6,
  border: '1px solid',
  fontSize: 10.5,
  fontWeight: 700,
  cursor: 'pointer',
};

const subToolPanel = {
  padding: '7px 8px',
  borderRadius: 7,
  background: 'var(--t-bg-panel)',
  border: '1px solid rgba(16,185,129,0.35)',
};

const presetChipBtn = {
  padding: '3px 7px',
  borderRadius: 5,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-deep)',
  color: 'var(--t-text-soft)',
  fontSize: 10,
  fontWeight: 600,
  cursor: 'pointer',
};

const miniSelectStyle = {
  padding: '3px 5px',
  borderRadius: 5,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-deep)',
  color: 'var(--t-text)',
  fontSize: 10,
  minWidth: 0,
};

const jointActionBtn = {
  padding: '3px 7px',
  borderRadius: 5,
  border: '1px solid',
  background: 'rgba(255,255,255,0.03)',
  fontSize: 10,
  fontWeight: 700,
  cursor: 'pointer',
};

const partRowCard = {
  padding: '5px 6px',
  borderRadius: 6,
  background: 'rgba(255,255,255,0.025)',
  border: '1px solid var(--t-border-soft, rgba(148,163,184,0.14))',
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
};

const jointPill = {
  fontSize: 9.5,
  fontWeight: 700,
  padding: '1px 5px',
  borderRadius: 999,
  border: '1px solid',
  background: 'rgba(255,255,255,0.04)',
};

const partActionEditBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 3,
  padding: '2px 6px',
  borderRadius: 4,
  border: '1px solid rgba(56,189,248,0.4)',
  background: 'rgba(56,189,248,0.12)',
  color: 'var(--t-accent-light)',
  fontSize: 9.5,
  fontWeight: 700,
  cursor: 'pointer',
};

const partActionIconBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 20,
  height: 20,
  borderRadius: 4,
  border: '1px solid var(--t-border-strong)',
  background: 'transparent',
  color: 'var(--t-text-mute)',
  cursor: 'pointer',
  padding: 0,
};
