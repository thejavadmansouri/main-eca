import React, { useMemo, useState } from 'react';
import {
  X,
  ClipboardList,
  Printer,
  Factory,
  CircleCheck,
  Package,
  Loader2,
  RefreshCw,
  ArrowLeft,
  FolderTree,
  Table2,
  CloudUpload,
  CheckSquare,
  AlertTriangle,
} from 'lucide-react';
import { useDoorStore } from '../store/useDoorStore';
import {
  generateOrderProductionMap,
  buildStationSheet,
  computeOrderLifecycle,
} from '../utils/routingEngine';
import { buildProductionPackage, queryKardoOrderStatus } from '../utils/productionPackage';
import { getSyncHistory, submitOrderToKardo } from '../utils/kardoApiBridge';
import { saveTextFile } from '../utils/saveFile';
import { loadSettings, loadToken } from '../io/kardoApi';
import { calculateProjectPricing } from '../utils/pricingEngine';

/**
 * برد تولید و مرحله‌بندی سفارش (Production & Staging Board)
 *   ۱. استپر ۵ مرحله‌ای کل پروژه + کارت هوشمند «مرحله بعدی شما»
 *   ۲. نوار پیشرفت ایستگاه‌های استاندارد کارگاه MDF (برش ← نوار PVC ← گازور/CNC ← پوشش ← مونتاژ)
 *   ۳. نمای درختی بر اساس یونیت مادر (کافی‌بار، هود، سینک...) یا ماتریس یکپارچه قطعات
 *   ۴. ارسال مستقیم و تبدیل به سفارش تولید در کاردو ERP (پورت ۳۰۰۰)
 */
export function ProductionBoard({ onClose, onJumpToNesting, onOpenKardoSync }) {
  const {
    orderList,
    catalogs,
    nestingResult,
    cutPartsStatus,
    stationPartsStatus,
    projectMeta,
    shopCurrency,
    setProjectMeta,
    togglePartStation,
    setPartCard,
  } = useDoorStore();

  const [activeStation, setActiveStation] = useState(null);
  const [boardView, setBoardView] = useState('units'); // 'units' | 'matrix'
  const [exporting, setExporting] = useState(false);
  const [syncingDirect, setSyncingDirect] = useState(false);
  const [kardoCode, setKardoCode] = useState(() => projectMeta?.orderCode || getSyncHistory()[0]?.code || '');
  const [kardoStatus, setKardoStatus] = useState(null);
  const [kardoLoading, setKardoLoading] = useState(false);
  const [promoting, setPromoting] = useState(false);
  const [promoteResult, setPromoteResult] = useState(null);
  const [packageNotice, setPackageNotice] = useState('');

  const lifecycle = useMemo(
    () =>
      computeOrderLifecycle({
        orderList,
        nestingResult,
        cutPartsStatus,
        stationPartsStatus,
        catalogs,
        hasSyncedToErp: Boolean(kardoCode || getSyncHistory().length > 0),
      }),
    [orderList, nestingResult, cutPartsStatus, stationPartsStatus, catalogs, kardoCode],
  );

  const map = useMemo(
    () => generateOrderProductionMap(orderList, { cutPartsStatus, stationPartsStatus }, catalogs),
    [orderList, catalogs, cutPartsStatus, stationPartsStatus],
  );

  const unitGroups = useMemo(() => {
    const statusById = new Map(lifecycle.unitStatuses.map((u) => [u.orderItemId, u]));
    return orderList.map((item) => ({
      orderItem: item,
      status: statusById.get(item.id),
      rows: map.rows.filter((r) => r.orderItemId === item.id),
    }));
  }, [orderList, lifecycle.unitStatuses, map.rows]);

  const aggregatedHardwareAndAccessories = useMemo(() => {
    const hwMap = new Map();
    const accMap = new Map();
    orderList.forEach((item) => {
      const qty = item.quantity || 1;
      (item.hardwareList || []).forEach((h) => {
        const prev = hwMap.get(h.id) || { label: h.label, unit: h.unit || 'عدد', qty: 0 };
        prev.qty += (h.qty || 0) * qty;
        hwMap.set(h.id, prev);
      });
      (item.accessoriesList || []).forEach((a) => {
        const prev = accMap.get(a.name) || { name: a.name, unit: a.unit || 'عدد', qty: 0 };
        prev.qty += (a.qty || 0) * qty;
        accMap.set(a.name, prev);
      });
    });
    return {
      hardware: Array.from(hwMap.values()),
      accessories: Array.from(accMap.values()),
    };
  }, [orderList]);

  const stationSheet = activeStation ? buildStationSheet(activeStation, map) : null;

  const isRowStationDone = (row, sid) =>
    sid === 'cut'
      ? Boolean(
          cutPartsStatus[row.partKey]?.isCut ||
            cutPartsStatus[row.part.id]?.isCut ||
            cutPartsStatus[row.part.name]?.isCut,
        )
      : Boolean(
          stationPartsStatus[row.partKey]?.[sid] ||
            stationPartsStatus[row.part.name]?.[sid] ||
            row.part.stationDone?.[sid],
        );

  /* تیک زدن یکجای ایستگاه بعدی برای تمام قطعات یک یونیت (مثلاً وقتی کل قطعات کافی‌بار برش خورد) */
  const handleCompleteUnitNextStation = (rows, stationId) => {
    if (!stationId) return;
    rows.forEach((row) => {
      if (row.route.includes(stationId) && !isRowStationDone(row, stationId)) {
        togglePartStation(row.partKey, stationId);
      }
    });
  };

  const handleNextActionClick = () => {
    const na = lifecycle.nextAction;
    if (!na) return;
    if (na.actionKey === 'goto_nesting' && onJumpToNesting) {
      onJumpToNesting();
    } else if (na.actionKey === 'open_station' && na.stationId) {
      setActiveStation(na.stationId);
    } else if (na.actionKey === 'open_kardo_sync') {
      if (onOpenKardoSync) onOpenKardoSync();
    }
  };

  const handleQuickSendToKardo = async () => {
    setSyncingDirect(true);
    setKardoStatus(null);
    try {
      const settings = loadSettings();
      const token = loadToken();
      if (!token) {
        if (onOpenKardoSync) {
          onOpenKardoSync();
          setSyncingDirect(false);
          return;
        }
        throw new Error('ابتدا از بخش همگام‌سازی کاردو وارد حساب کاربری شوید.');
      }
      const pricing = calculateProjectPricing(orderList, nestingResult);
      const res = await submitOrderToKardo(
        orderList,
        {
          projectTitle:
            projectMeta?.projectTitle ||
            (orderList[0]?.sourceFileName
              ? `پروژه ${orderList[0].sourceFileName}`
              : `سفارش کاردو AI (${orderList.length} یونیت)`),
          customerId: projectMeta?.customerId || undefined,
          customerName: projectMeta?.customerName || undefined,
          customerPhone: projectMeta?.customerPhone || undefined,
          pricing,
          storedUnit: shopCurrency?.storedUnit || 'RIAL',
          token,
        },
        settings.baseUrl,
      );
      if (res?.code) {
        setKardoCode(res.code);
        setProjectMeta?.({
          orderId: res.id || '',
          orderCode: res.code,
          trackingToken: res.trackingToken || '',
          intakeStage: res.intakeStage || '',
        });
        setKardoStatus({
          stage: res.intakeStage || res.stage || 'ثبت در کاردو ERP',
          intakeStage: res.intakeStage || null,
          trackingToken: res.trackingToken || null,
          code: res.code,
          title: res.projectTitle || res.title,
        });
      }
    } catch (e) {
      setKardoStatus({ error: e?.message || 'ارسال به کاردو ERP ناموفق بود (آیا سرور پورت ۳۰۰۰ فعال است؟)' });
    } finally {
      setSyncingDirect(false);
    }
  };

  const handleExportPackage = async () => {
    setExporting(true);
    setPackageNotice('');
    try {
      const store = useDoorStore.getState();
      const pkg = buildProductionPackage(store);
      const ok = await saveTextFile({
        content: JSON.stringify(pkg, null, 2),
        defaultName: `kardo-production-${new Date().toISOString().slice(0, 10)}.json`,
        extension: 'json',
        filterName: 'Kardo Production Package',
        mimeType: 'application/json;charset=utf-8',
      });
      if (!ok) setPackageNotice('دانلود انجام نشد — پنجرهٔ دانلود ممکن است مسدود شده باشد.');
    } catch (e) {
      setPackageNotice(`خطا در تولید پکیج: ${e?.message || 'نامشخص'}`);
    } finally {
      setExporting(false);
    }
  };

  const handleQueryKardo = async () => {
    if (!kardoCode.trim()) return;
    setKardoLoading(true);
    setKardoStatus(null);
    setPromoteResult(null);
    try {
      const settings = loadSettings();
      const data = await queryKardoOrderStatus(kardoCode.trim(), settings.baseUrl);
      setKardoStatus(data);
    } catch (e) {
      setKardoStatus({ error: e?.message || 'استعلام ناموفق بود' });
    } finally {
      setKardoLoading(false);
    }
  };

  const handlePromoteToProduction = async () => {
    if (!kardoCode.trim()) return;
    setPromoting(true);
    setPromoteResult(null);
    try {
      const { promoteDesignerOrderToKardo } = await import('../utils/kardoApiBridge');
      const settings = loadSettings();
      const data = await promoteDesignerOrderToKardo(kardoCode.trim(), { baseUrl: settings.baseUrl });
      setPromoteResult(data);
    } catch (e) {
      setPromoteResult({ error: e?.message || 'تبدیل به تولید ناموفق بود' });
    } finally {
      setPromoting(false);
    }
  };

  if (!orderList.length) {
    return (
      <div style={overlay} onClick={onClose}>
        <div style={modal} onClick={(e) => e.stopPropagation()}>
          <div style={header}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={headerBadge}>
                <ClipboardList size={18} />
              </div>
              <h3 style={{ margin: 0, fontSize: 16 }}>بورد مراحل تولید و ایستگاه‌های کارگاه</h3>
            </div>
            <button onClick={onClose} style={iconBtn}>
              <X size={16} />
            </button>
          </div>
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--t-text-faint)' }}>
            هنوز سفارشی ثبت نشده — از تب طراحی آشپزخانه یا ورود نقشه (اتوکد / 3ds Max)، سفارش بسازید.
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={overlay} onClick={onClose}>
      <div style={{ ...modal, width: 'min(1160px, 96vw)' }} onClick={(e) => e.stopPropagation()}>
        {/* هدر */}
        <div style={header} className="no-print">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ ...headerBadge, background: 'var(--t-success)' }}>
              <ClipboardList size={18} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: 16 }}>
                بورد مرحله‌بندی سفارش و ایستگاه‌های کارگاه MDF
              </h3>
              <span style={{ fontSize: 11, color: 'var(--t-text-faint)' }}>
                {orderList.length} یونیت / گروه مادر ({map.rows.length} ردیف قطعه) • زنجیره استاندارد: برش ورق ← نوار PVC ← گازور/CNC ← پوشش ← مونتاژ یونیت
              </span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--t-success-light)' }}>
              پیشرفت کل کارگاه: {map.completionPercent}٪
            </span>
            <button
              type="button"
              onClick={handleExportPackage}
              disabled={exporting}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                padding: '5px 10px',
                borderRadius: 7,
                border: '1px solid rgba(99,102,241,0.4)',
                background: 'rgba(99,102,241,0.1)',
                color: '#818cf8',
                fontSize: 11.5,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {exporting ? <Loader2 size={14} /> : <Package size={14} />}
              <span>پکیج JSON تولید</span>
            </button>
            <button onClick={onClose} style={iconBtn}>
              <X size={16} />
            </button>
          </div>
        </div>

        {/* ۱. استپر ۵ مرحله‌ای کل پروژه + بنر راهنمای «مرحله بعدی شما» */}
        <div style={lifecycleBanner} className="no-print">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(120px, 1fr))', gap: 6, marginBottom: 10 }}>
            {lifecycle.stages.map((st) => (
              <div
                key={st.id}
                style={{
                  padding: '6px 9px',
                  borderRadius: 8,
                  border: `1px solid ${
                    st.active
                      ? 'var(--t-accent-light)'
                      : st.done
                        ? 'rgba(22,163,74,0.45)'
                        : 'var(--t-border)'
                  }`,
                  background: st.active
                    ? 'rgba(2,132,199,0.18)'
                    : st.done
                      ? 'rgba(22,163,74,0.1)'
                      : 'var(--t-bg-panel)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: 11,
                }}
              >
                <span
                  style={{
                    fontWeight: st.active || st.done ? 700 : 500,
                    color: st.done ? 'var(--t-success-light)' : st.active ? '#fff' : 'var(--t-text-mute)',
                  }}
                >
                  {st.label}
                </span>
                <span style={{ fontSize: 10, color: 'var(--t-text-faint)' }}>
                  {st.done ? '✓' : `${st.percent}%`}
                </span>
              </div>
            ))}
          </div>

          {lifecycle.nextAction && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <div>
                <div style={{ fontSize: 13, fontWeight: 800, color: '#38bdf8' }}>
                  {lifecycle.nextAction.title}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--t-text-soft2)', marginTop: 2 }}>
                  {lifecycle.nextAction.detail}
                </div>
              </div>
              <button type="button" onClick={handleNextActionClick} style={primaryBtn}>
                <span>{lifecycle.nextAction.actionLabel}</span>
                <ArrowLeft size={14} />
              </button>
            </div>
          )}
        </div>

        {/* ۲. نوار اتصال زنده و مرحله‌بندی در بک‌اند اصلی کاردو ERP (پورت ۳۰۰۰) */}
        <div
          className="no-print"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
            padding: '7px 18px',
            borderBottom: '1px solid var(--t-border)',
            background: 'var(--t-bg-deep)',
          }}
        >
          <button
            type="button"
            onClick={handleQuickSendToKardo}
            disabled={syncingDirect}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '5px 11px',
              borderRadius: 6,
              border: '1px solid rgba(99,102,241,0.45)',
              background: '#4338ca',
              color: '#fff',
              fontSize: 11.5,
              fontWeight: 700,
              cursor: syncingDirect ? 'wait' : 'pointer',
            }}
          >
            {syncingDirect ? <Loader2 size={13} /> : <CloudUpload size={13} />}
            <span>ارسال مستقیم سفارش به کاردو ERP (:3000)</span>
          </button>

          <input
            value={kardoCode}
            onChange={(e) => setKardoCode(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleQueryKardo();
            }}
            placeholder="کد سفارش کاردو (مثلاً 59C01K)"
            style={{
              flex: '0 1 220px',
              minWidth: 150,
              padding: '4px 8px',
              fontSize: 11.5,
              borderRadius: 6,
              border: '1px solid var(--t-border)',
              background: 'var(--t-bg-app)',
              color: 'var(--t-text)',
            }}
          />
          <button
            type="button"
            onClick={handleQueryKardo}
            disabled={kardoLoading || !kardoCode.trim()}
            style={secondarySmallBtn}
          >
            {kardoLoading ? <Loader2 size={12} /> : <RefreshCw size={12} />}
            <span>استعلام مرحله در ERP</span>
          </button>

          {/^DSGN-/i.test(kardoCode.trim()) && (
            <button
              type="button"
              onClick={handlePromoteToProduction}
              disabled={promoting || !kardoCode.trim()}
              title="تبدیل پیش‌سفارش مهمان به سفارش تولید رسمی ایستگاهی در کاردو"
              style={{
                ...secondarySmallBtn,
                borderColor: 'rgba(52,211,153,0.45)',
                background: 'rgba(52,211,153,0.12)',
                color: '#34d399',
              }}
            >
              {promoting ? <Loader2 size={12} /> : <Package size={12} />}
              <span>تبدیل به دستور تولید کارگاه ERP</span>
            </button>
          )}

          {kardoStatus && (
            <span style={{ fontSize: 11.5, color: kardoStatus.error ? '#f87171' : 'var(--t-success-light)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              {kardoStatus.error ? (
                <>
                  <AlertTriangle size={12} />
                  <span>{kardoStatus.error}</span>
                </>
              ) : (
                <>
                  وضعیت در کاردو ERP: <strong>{kardoStatus.intakeStage || kardoStatus.stage || 'ثبت‌شده'}</strong> ({kardoStatus.code || kardoCode})
                  {kardoStatus.trackingToken ? ` · رهگیری: ${kardoStatus.trackingToken}` : ''}
                </>
              )}
            </span>
          )}
          {packageNotice && (
            <span style={{ fontSize: 11.5, color: '#f87171', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <AlertTriangle size={12} />
              <span>{packageNotice}</span>
            </span>
          )}
          {promoteResult && (
            <span style={{ fontSize: 11.5, color: promoteResult.error ? '#f87171' : 'var(--t-success-light)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              {promoteResult.error ? (
                <>
                  <AlertTriangle size={12} />
                  <span>{promoteResult.error}</span>
                </>
              ) : promoteResult.alreadyPromoted
                ? `قبلاً در کارگاه ثبت شده → ${promoteResult.orderCode}`
                : `✓ دستور تولید کارگاه ${promoteResult.orderCode} ساخته شد (${promoteResult.totalPieces} قطعه)`}
            </span>
          )}
        </div>

        {/* ۳. نوار ایستگاه‌های کارگاه */}
        <div style={stationRow} className="no-print">
          {map.stations.map((st) => {
            const stat = map.stationStats[st.id];
            if (!stat || stat.total === 0) return null;
            return (
              <div
                key={st.id}
                onClick={() => setActiveStation(activeStation === st.id ? null : st.id)}
                style={{
                  ...stationCard,
                  borderColor: activeStation === st.id ? st.color : 'var(--t-border)',
                  background: activeStation === st.id ? `${st.color}18` : 'var(--t-bg-panel)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--t-text-soft)' }}>{st.label}</span>
                  <Factory size={13} color={st.color} />
                </div>
                <div style={progressTrack}>
                  <div style={{ ...progressFill, width: `${stat?.percent || 0}%`, background: st.color }} />
                </div>
                <div style={{ fontSize: 10.5, color: 'var(--t-text-faint)' }}>
                  {stat?.done || 0} از {stat?.total || 0} قطعه ({stat?.percent || 0}٪)
                </div>
              </div>
            );
          })}
        </div>

        {/* برگه چاپی ایستگاه انتخاب‌شده */}
        {stationSheet && (
          <div style={sheetBox}>
            <div
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}
              className="no-print"
            >
              <span style={{ fontSize: 13, fontWeight: 700, color: stationSheet.station.color }}>
                برگه ایستگاه: {stationSheet.station.label} ({stationSheet.totalParts} قطعه)
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button onClick={() => window.print()} style={primaryBtn}>
                  <Printer size={14} /> چاپ برگه ایستگاه
                </button>
                <button onClick={() => setActiveStation(null)} style={secondarySmallBtn}>
                  بستن برگه
                </button>
              </div>
            </div>
            <table style={table}>
              <thead>
                <tr>
                  <th style={th}>قطعه</th>
                  <th style={th}>یونیت مادر</th>
                  <th style={th}>تعداد</th>
                  <th style={th}>ابعاد</th>
                  <th style={th}>شرح عملیات ایستگاه</th>
                </tr>
              </thead>
              <tbody>
                {stationSheet.jobs.map((j) => (
                  <tr key={j.partKey} style={tr}>
                    <td style={{ ...td, color: '#0f172a', fontWeight: 600 }}>{j.name}</td>
                    <td style={{ ...td, color: '#334155' }}>{j.orderTitle}</td>
                    <td style={{ ...td, color: '#0f172a' }}>{j.quantity}</td>
                    <td style={{ ...td, color: '#0f172a' }}>{j.dimensions}</td>
                    <td style={{ ...td, color: '#1e293b' }}>{j.taskNote}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* سوییچ بین نمای درختی یونیت‌ها و ماتریس کل قطعات */}
        <div
          className="no-print"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '10px 18px 6px',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              onClick={() => setBoardView('units')}
              style={{
                ...secondarySmallBtn,
                background: boardView === 'units' ? 'var(--t-accent)' : 'var(--t-bg-panel)',
                color: boardView === 'units' ? '#fff' : 'var(--t-text-soft)',
              }}
            >
              <FolderTree size={13} />
              مرحله‌بندی درختی بر اساس یونیت (کافی‌بار / هود / ...)
            </button>
            <button
              type="button"
              onClick={() => setBoardView('matrix')}
              style={{
                ...secondarySmallBtn,
                background: boardView === 'matrix' ? 'var(--t-accent)' : 'var(--t-bg-panel)',
                color: boardView === 'matrix' ? '#fff' : 'var(--t-text-soft)',
              }}
            >
              <Table2 size={13} />
              ماتریس یکپارچه کل قطعات ({map.rows.length})
            </button>
          </div>
          <span style={{ fontSize: 11, color: 'var(--t-text-faint)' }}>
            روی هر دایره کلیک کنید تا انجام آن مرحله ثبت شود و «مرحله بعدی» به‌روز گردد
          </span>
        </div>

        {/* ۴. بدنه اصلی: نمای درختی یونیت‌به‌یک یا ماتریس یکپارچه */}
        <div style={{ overflowY: 'auto', flex: 1, padding: '0 18px' }} className="no-print">
          {boardView === 'units' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {unitGroups.map(({ orderItem, status, rows }) => (
                <div
                  key={orderItem.id}
                  style={{
                    border: '1px solid var(--t-border-strong)',
                    borderRadius: 10,
                    background: 'var(--t-bg-panel)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '8px 12px',
                      background: 'var(--t-bg-deep)',
                      borderBottom: '1px solid var(--t-border)',
                      flexWrap: 'wrap',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 13, color: 'var(--t-text)' }}>{orderItem.title}</strong>
                      <span style={{ fontSize: 11, color: 'var(--t-text-faint)' }} dir="ltr">
                        {orderItem.width}×{orderItem.height}
                        {orderItem.depth ? `×${orderItem.depth}` : ''}mm
                      </span>
                      {status && (
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: 999,
                            background: status.isCompleted
                              ? 'rgba(22,163,74,0.18)'
                              : status.isReadyForAssembly
                                ? 'rgba(245,158,11,0.18)'
                                : 'rgba(56,189,248,0.15)',
                            color: status.isCompleted
                              ? 'var(--t-success-light)'
                              : status.isReadyForAssembly
                                ? '#fbbf24'
                                : '#38bdf8',
                          }}
                        >
                          {status.nextStationLabel} ({status.percent}٪)
                        </span>
                      )}
                    </div>

                    {status?.nextStationId && (
                      <button
                        type="button"
                        onClick={() => handleCompleteUnitNextStation(rows, status.nextStationId)}
                        style={{
                          ...secondarySmallBtn,
                          borderColor: 'rgba(56,189,248,0.4)',
                          color: '#38bdf8',
                        }}
                      >
                        <CheckSquare size={12} />
                        <span>تکمیل مرحله فعلی کل این یونیت</span>
                      </button>
                    )}
                  </div>

                  <table style={{ ...table, minWidth: 680 }}>
                    <thead>
                      <tr>
                        <th style={th}>ریزقطعه</th>
                        <th style={th}>تعداد</th>
                        <th style={th}>ابعاد</th>
                        {map.stations
                          .filter((st) => map.stationStats[st.id]?.total > 0)
                          .map((st) => (
                            <th key={st.id} style={{ ...th, textAlign: 'center', color: st.color }}>
                              {st.label}
                            </th>
                          ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row) => {
                        const cleanName = String(row.part.name || row.partKey).replace(
                          `${orderItem.title} — `,
                          '',
                        );
                        return (
                          <tr key={`${row.orderItemId}-${row.partKey}`} style={tr}>
                            <td style={td}>
                              <button
                                onClick={() => setPartCard(row.part.id || row.partKey)}
                                style={partCardBtn}
                              >
                                {cleanName}
                              </button>
                            </td>
                            <td style={td}>{row.quantity}</td>
                            <td style={{ ...td, fontSize: 11, color: 'var(--t-text-faint)' }} dir="ltr">
                              {Math.round(row.part.length || 0)}×{Math.round(row.part.width || 0)}×
                              {row.part.thickness || 18}
                            </td>
                            {map.stations
                              .filter((st) => map.stationStats[st.id]?.total > 0)
                              .map((st) => {
                                const inRoute = row.route.includes(st.id);
                                const done = isRowStationDone(row, st.id);
                                return (
                                  <td
                                    key={st.id}
                                    onClick={() => inRoute && togglePartStation(row.partKey, st.id)}
                                    style={{
                                      ...td,
                                      textAlign: 'center',
                                      cursor: inRoute ? 'pointer' : 'default',
                                      color: !inRoute
                                        ? 'var(--t-border-strong)'
                                        : done
                                          ? 'var(--t-success-light)'
                                          : st.color,
                                    }}
                                  >
                                    {!inRoute ? (
                                      '—'
                                    ) : done ? (
                                      <CircleCheck size={14} style={{ verticalAlign: 'middle' }} />
                                    ) : (
                                      '●'
                                    )}
                                  </td>
                                );
                              })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          ) : (
            <table style={{ ...table, minWidth: 720 }}>
              <thead>
                <tr>
                  <th style={th}>قطعه</th>
                  <th style={th}>یونیت مادر</th>
                  <th style={th}>تعداد</th>
                  {map.stations.map((st) => (
                    <th key={st.id} style={{ ...th, textAlign: 'center', color: st.color }}>
                      {st.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {map.rows.map((row) => (
                  <tr key={`${row.orderItemId}-${row.partKey}`} style={tr}>
                    <td style={td}>
                      <button
                        onClick={() => setPartCard(row.part.id || row.partKey)}
                        style={partCardBtn}
                      >
                        {row.part.name || row.partKey}
                      </button>
                    </td>
                    <td style={{ ...td, color: 'var(--t-text-faint)' }}>{row.orderTitle}</td>
                    <td style={td}>{row.quantity}</td>
                    {map.stations.map((st) => {
                      const inRoute = row.route.includes(st.id);
                      const done = isRowStationDone(row, st.id);
                      return (
                        <td
                          key={st.id}
                          onClick={() => inRoute && togglePartStation(row.partKey, st.id)}
                          style={{
                            ...td,
                            textAlign: 'center',
                            cursor: inRoute ? 'pointer' : 'default',
                            color: !inRoute
                              ? 'var(--t-border-strong)'
                              : done
                                ? 'var(--t-success-light)'
                                : st.color,
                          }}
                        >
                          {!inRoute ? (
                            '—'
                          ) : done ? (
                            <CircleCheck size={14} style={{ verticalAlign: 'middle' }} />
                          ) : (
                            '●'
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* خلاصه کل یراق‌آلات بلوم و لوازم کارگاهی مورد نیاز پروژه */}
        {(aggregatedHardwareAndAccessories.hardware.length > 0 ||
          aggregatedHardwareAndAccessories.accessories.length > 0) && (
          <div
            style={{ padding: '10px 18px 0', borderTop: '1px solid var(--t-border)', marginTop: 8 }}
            className="no-print"
          >
            <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--t-accent-light)', marginBottom: 6 }}>
              لیست تجمیعی یراق‌آلات بلوم و لوازم کارگاهی مورد نیاز کل پروژه:
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {aggregatedHardwareAndAccessories.hardware.map((h, i) => (
                <span key={`hw_${i}`} style={bomChip}>
                  {h.label}: <strong>{Number(h.qty.toFixed(2))} {h.unit}</strong>
                </span>
              ))}
              {aggregatedHardwareAndAccessories.accessories.map((a, i) => (
                <span key={`acc_${i}`} style={{ ...bomChip, borderColor: 'rgba(245, 158, 11, 0.35)' }}>
                  {a.name}: <strong>{Number(a.qty.toFixed(1))} {a.unit}</strong>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ── استایل‌ها ── */
const overlay = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(2,6,23,0.75)',
  zIndex: 1000,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  direction: 'rtl',
};
const modal = {
  width: 'min(960px, 95vw)',
  maxHeight: '92vh',
  background: 'var(--t-bg-modal)',
  border: '1px solid var(--t-border)',
  borderRadius: 14,
  display: 'flex',
  flexDirection: 'column',
  boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
  padding: '0 0 14px',
};
const header = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  padding: '12px 18px',
  borderBottom: '1px solid var(--t-border)',
  gap: 8,
  flexWrap: 'wrap',
};
const headerBadge = {
  width: 34,
  height: 34,
  borderRadius: 8,
  background: 'var(--t-success)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: '#fff',
};
const lifecycleBanner = {
  padding: '10px 18px',
  background: 'rgba(2, 132, 199, 0.08)',
  borderBottom: '1px solid var(--t-border)',
};
const stationRow = {
  display: 'flex',
  gap: 8,
  padding: '10px 18px 0',
  overflowX: 'auto',
  flexWrap: 'wrap',
};
const stationCard = {
  minWidth: 155,
  flex: 1,
  background: 'var(--t-bg-panel)',
  border: '1px solid var(--t-border)',
  borderRadius: 9,
  padding: '8px 10px',
  cursor: 'pointer',
};
const progressTrack = { height: 5, background: 'var(--t-border)', borderRadius: 999, margin: '6px 0 4px' };
const progressFill = { height: '100%', borderRadius: 999, transition: 'width 0.3s ease' };
const sheetBox = {
  margin: '10px 18px 0',
  background: '#fff',
  borderRadius: 10,
  padding: 14,
  color: '#0f172a',
  direction: 'rtl',
};
const table = { width: '100%', borderCollapse: 'collapse', fontSize: 12 };
const th = {
  textAlign: 'right',
  color: 'var(--t-text-faint)',
  fontWeight: 600,
  padding: '6px 8px',
  borderBottom: '1px solid var(--t-border)',
};
const tr = { borderBottom: '1px solid var(--t-border-soft)' };
const td = { color: 'var(--t-text-soft)', padding: '6px 8px' };
const partCardBtn = {
  background: 'transparent',
  border: 'none',
  color: 'var(--t-accent-light)',
  cursor: 'pointer',
  fontSize: 12,
  fontWeight: 600,
  padding: 0,
  textAlign: 'right',
  textDecoration: 'underline',
  textDecorationStyle: 'dotted',
};
const bomChip = {
  fontSize: 10.5,
  background: 'var(--t-bg-panel)',
  border: '1px solid var(--t-border)',
  color: 'var(--t-text-soft2)',
  padding: '3px 9px',
  borderRadius: 999,
};
const primaryBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  background: 'var(--t-accent)',
  color: '#fff',
  border: 'none',
  borderRadius: 7,
  padding: '7px 14px',
  fontSize: 12,
  fontWeight: 700,
  cursor: 'pointer',
};
const secondarySmallBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  padding: '4px 10px',
  borderRadius: 6,
  border: '1px solid var(--t-border)',
  background: 'var(--t-bg-panel)',
  color: 'var(--t-text-soft)',
  fontSize: 11.5,
  fontWeight: 600,
  cursor: 'pointer',
};
const iconBtn = {
  background: 'var(--t-border)',
  border: '1px solid var(--t-border-strong)',
  color: 'var(--t-text-soft2)',
  width: 30,
  height: 30,
  borderRadius: 6,
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
};

export default ProductionBoard;
