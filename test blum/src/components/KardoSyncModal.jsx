import React, { useEffect, useState } from 'react';
import {
  X,
  CloudUpload,
  Wifi,
  WifiOff,
  CheckCircle2,
  Copy,
  Search,
  Send,
  History,
  LogIn,
} from 'lucide-react';
import { useDoorStore } from '../store/useDoorStore';
import {
  getKardoApiUrl,
  setKardoApiUrl,
  checkKardoApiHealth,
  submitOrderToKardo,
  fetchOrderStatusFromKardo,
  getSyncHistory,
} from '../utils/kardoApiBridge';
import {
  loadToken,
  loadSettings,
  login,
  getShopSettings,
  clearToken,
} from '../io/kardoApi';
import {
  calculateProjectPricing,
  convertCurrencyAmount,
  currencyUnitLabel,
  normalizeCurrencyUnit,
} from '../utils/pricingEngine';

/**
 * مودال ارسال سفارش به بک‌اند کاردو (Warehouse OS API روی پورت ۳۰۰۰)
 */
export function KardoSyncModal({ onClose }) {
  const {
    orderList,
    nestingResult,
    projectMeta,
    setProjectMeta,
    shopCurrency,
    setShopCurrency,
  } = useDoorStore();

  const [apiUrl, setApiUrl] = useState(() => getKardoApiUrl());
  const [health, setHealth] = useState(null); // { ok, error }
  const [checking, setChecking] = useState(false);

  const [token, setToken] = useState(() => loadToken());
  const [username, setUsername] = useState(() => loadSettings().username || 'admin');
  const [password, setPassword] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);
  const [guestMode, setGuestMode] = useState(false);

  const [projectTitle, setProjectTitle] = useState(
    () => projectMeta?.projectTitle || `پروژه کاردو AI - ${new Date().toLocaleDateString('fa-IR')}`
  );
  const [clientName, setClientName] = useState(() => projectMeta?.customerName || '');
  const [clientPhone, setClientPhone] = useState(() => projectMeta?.customerPhone || '');
  const [designerName, setDesignerName] = useState('');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submittedResult, setSubmittedResult] = useState(null);
  const [history, setHistory] = useState(() => getSyncHistory());

  const [lookupCode, setLookupCode] = useState('');
  const [lookupResult, setLookupResult] = useState(null);
  const [lookupError, setLookupError] = useState('');

  useEffect(() => {
    let cancelled = false;
    if (!token) return undefined;
    getShopSettings(apiUrl, token).then((cfg) => {
      if (!cancelled && cfg) {
        setShopCurrency?.({
          storedUnit: normalizeCurrencyUnit(cfg.storedUnit),
          panelUnit: normalizeCurrencyUnit(cfg.panelUnit),
          siteUnit: normalizeCurrencyUnit(cfg.siteUnit),
        });
      }
    });
    return () => { cancelled = true; };
  }, [apiUrl, token, setShopCurrency]);

  const displayUnit = normalizeCurrencyUnit(shopCurrency?.panelUnit || 'TOMAN');
  const storedUnit = normalizeCurrencyUnit(shopCurrency?.storedUnit || 'RIAL');
  const pricing = calculateProjectPricing(orderList, nestingResult);
  const totalPriceToman = pricing?.customerInvoice?.finalPayableTotal
    ?? orderList.reduce((sum, item) => sum + (item.totalPrice || 0), 0);
  const displayPrice = convertCurrencyAmount(totalPriceToman, 'TOMAN', displayUnit);
  const totalParts = orderList.reduce(
    (sum, item) => sum + ((Array.isArray(item.parts) && item.parts.length) || 1) * (item.quantity || 1),
    0
  );

  const handleTestConnection = async () => {
    setChecking(true);
    const cleaned = setKardoApiUrl(apiUrl);
    setApiUrl(cleaned);
    const res = await checkKardoApiHealth(cleaned);
    setHealth(res);
    setChecking(false);
  };

  const handleLogin = async () => {
    setSubmitError('');
    setLoggingIn(true);
    try {
      const cleaned = setKardoApiUrl(apiUrl);
      setApiUrl(cleaned);
      const res = await login({ username, password, baseUrl: cleaned });
      setToken(res?.access_token || loadToken());
      setPassword('');
    } catch (err) {
      setSubmitError(err?.message || 'ورود به کاردو ناموفق بود');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError('');
    setSubmittedResult(null);
    try {
      const res = await submitOrderToKardo(
        orderList,
        {
          projectTitle,
          customerName: clientName || undefined,
          clientName: clientName || undefined,
          customerPhone: clientPhone || undefined,
          clientPhone: clientPhone || undefined,
          designerName: designerName || undefined,
          notes: notes || undefined,
          pricing,
          storedUnit,
          token: token || undefined,
          guestMode,
        },
        apiUrl
      );
      setSubmittedResult(res);
      setHistory(getSyncHistory());
      setProjectMeta?.({
        orderId: res.id || projectMeta?.orderId || '',
        orderCode: res.code || projectMeta?.orderCode || '',
        trackingToken: res.trackingToken || projectMeta?.trackingToken || '',
        intakeStage: res.intakeStage || res.stage || '',
        customerName: clientName || projectMeta?.customerName || '',
        customerPhone: clientPhone || projectMeta?.customerPhone || '',
        projectTitle: projectTitle || projectMeta?.projectTitle || '',
      });
    } catch (err) {
      setSubmitError(err?.message || 'خطا در ارسال به سرور کاردو');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLookup = async () => {
    if (!lookupCode.trim()) return;
    setLookupError('');
    setLookupResult(null);
    try {
      const data = await fetchOrderStatusFromKardo(lookupCode, {
        baseUrl: apiUrl,
        token: token || undefined,
        guestMode,
      });
      setLookupResult(data);
    } catch (err) {
      setLookupError(err?.message || 'یافت نشد');
    }
  };

  return (
    <div style={overlay} onClick={onClose} dir="rtl">
      <div style={modal} role="dialog" aria-modal="true" aria-label="ارسال سفارش به کاردو" onClick={(e) => e.stopPropagation()}>
        {/* هدر */}
        <div style={header}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={headerBadge}>
              <CloudUpload size={18} color="#fff" />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: 16, color: 'var(--t-text)' }}>
                همگام‌سازی با سامانه کاردو (Warehouse OS API)
              </h3>
              <span style={{ fontSize: 11, color: 'var(--t-text-faint)' }}>
                ارسال مستقیم لیست سفارش و قطعات به سرور کاردو (اختیاری)
              </span>
            </div>
          </div>
          <button onClick={onClose} style={iconBtn}>
            <X size={16} />
          </button>
        </div>

        {/* بدنه */}
        <div style={body}>
          {/* تنظیم آدرس سرور و تست اتصال */}
          <div style={sectionBox}>
            <label style={label}>آدرس سرور کاردو (API Base URL):</label>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                type="text"
                dir="ltr"
                value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)}
                placeholder="http://localhost:3000"
                style={{ ...input, flex: 1, fontFamily: 'monospace' }}
              />
              <button
                type="button"
                onClick={handleTestConnection}
                disabled={checking}
                style={secondaryBtn}
              >
                {health?.ok ? <Wifi size={14} color="#4ade80" /> : <WifiOff size={14} />}
                <span>{checking ? 'در حال بررسی...' : 'تست اتصال'}</span>
              </button>
            </div>
            {health && (
              <div
                style={{
                  marginTop: 8,
                  fontSize: 11,
                  color: health.ok ? '#4ade80' : '#f87171',
                  fontWeight: 600,
                }}
              >
                {health.ok
                  ? '✓ اتصال به سرور کاردو برقرار است.'
                  : `× ${health.error} — مطمئن شوید سرویس API کاردو روی پورت ۳۰۰۰ اجرا شده است.`}
              </div>
            )}

            {/* ورود احراز هویت‌شده برای ثبت مستقیم سفارش رسمی (/wood-industry/orders) */}
            <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--t-border)' }}>
              {token ? (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
                  <span style={{ color: '#4ade80', fontWeight: 700 }}>
                    ✓ احراز هویت فعال (ثبت مستقیم در /wood-industry/orders · واحد ذخیره: {currencyUnitLabel(storedUnit)})
                  </span>
                  <button
                    type="button"
                    onClick={() => { clearToken(); setToken(null); }}
                    style={miniBtn}
                  >
                    خروج
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="نام کاربری"
                    style={{ ...input, flex: '1 1 110px' }}
                  />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="رمز عبور"
                    style={{ ...input, flex: '1 1 110px' }}
                  />
                  <button
                    type="button"
                    onClick={handleLogin}
                    disabled={loggingIn || !password}
                    style={secondaryBtn}
                  >
                    <LogIn size={13} />
                    <span>{loggingIn ? 'در حال ورود...' : 'ورود به کاردو'}</span>
                  </button>
                </div>
              )}
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, fontSize: 11, color: 'var(--t-text-mute)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={guestMode}
                  onChange={(e) => setGuestMode(e.target.checked)}
                />
                <span>حالت مهمان (ارسال بدون ورود به صف پیش‌سفارش طراحان با شماره تماس معتبر)</span>
              </label>
            </div>
          </div>

          {/* فرم ارسال سفارش */}
          <form onSubmit={handleSubmit} style={sectionBox}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10, fontSize: 12 }}>
              <strong style={{ color: 'var(--t-text)' }}>مشخصات پروژه ارسالی</strong>
              <span style={{ color: 'var(--t-accent-light)' }}>
                {orderList.length} ردیف سفارش ({totalParts} قطعه) | {displayPrice.toLocaleString('fa-IR')} {currencyUnitLabel(displayUnit)}
              </span>
            </div>

            <div style={grid2}>
              <div>
                <label style={label}>عنوان پروژه</label>
                <input
                  type="text"
                  value={projectTitle}
                  onChange={(e) => setProjectTitle(e.target.value)}
                  style={input}
                  required
                />
              </div>
              <div>
                <label style={label}>نام طراح / ثبت‌کننده</label>
                <input
                  type="text"
                  value={designerName}
                  onChange={(e) => setDesignerName(e.target.value)}
                  placeholder="مثلاً: طراح کارگاه"
                  style={input}
                />
              </div>
              <div>
                <label style={label}>نام کارفرما / مشتری</label>
                <input
                  type="text"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="نام مشتری"
                  style={input}
                />
              </div>
              <div>
                <label style={label}>تلفن کارفرما</label>
                <input
                  type="text"
                  dir="ltr"
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  placeholder="0912..."
                  style={input}
                />
              </div>
            </div>

            <div style={{ marginTop: 10 }}>
              <label style={label}>توضیحات فنی</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="یادداشت برای واحد تولید یا فروش کاردو..."
                style={input}
              />
            </div>

            {submitError && (
              <div style={errorBox}>
                خطا در ارسال: {submitError}
              </div>
            )}

            {submittedResult && (
              <div style={successBox}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                  <CheckCircle2 size={16} />
                  <span>{submittedResult.message || 'سفارش تولید با موفقیت در کاردو ثبت شد!'}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                  <span>کد سفارش:</span>
                  <strong style={{ fontFamily: 'monospace', fontSize: 14 }}>{submittedResult.code}</strong>
                  {submittedResult.intakeStage && (
                    <span style={{ fontSize: 11, padding: '1px 6px', borderRadius: 4, background: 'rgba(255,255,255,0.12)' }}>
                      مرحله: {submittedResult.intakeStage}
                    </span>
                  )}
                  {submittedResult.trackingToken && (
                    <span style={{ fontSize: 11, fontFamily: 'monospace' }}>
                      توکن رهگیری: {submittedResult.trackingToken}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => navigator.clipboard?.writeText(submittedResult.code)}
                    style={miniBtn}
                    title="کپی کد سفارش"
                  >
                    <Copy size={12} /> کپی
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || orderList.length === 0}
              style={{
                ...primaryBtn,
                marginTop: 12,
                width: '100%',
                opacity: submitting || orderList.length === 0 ? 0.5 : 1,
                cursor: submitting || orderList.length === 0 ? 'not-allowed' : 'pointer',
              }}
            >
              <Send size={15} />
              <span>{submitting ? 'در حال ارسال به کاردو...' : 'ارسال سفارش به کاردو'}</span>
            </button>
          </form>

          {/* استعلام کد پیگیری و تاریخچه ارسال‌ها */}
          <div style={sectionBox}>
            <label style={label}>استعلام سفارش ارسال‌شده با کد پیگیری:</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                dir="ltr"
                value={lookupCode}
                onChange={(e) => setLookupCode(e.target.value)}
                placeholder="59C01K"
                style={{ ...input, flex: 1, fontFamily: 'monospace' }}
              />
              <button type="button" onClick={handleLookup} style={secondaryBtn}>
                <Search size={14} /> استعلام
              </button>
            </div>
            {lookupError && <div style={{ color: '#f87171', fontSize: 11, marginTop: 6 }}>{lookupError}</div>}
            {lookupResult && (
              <div style={{ marginTop: 8, fontSize: 12, color: 'var(--t-text-soft2)', background: 'var(--t-bg-panel)', padding: 8, borderRadius: 8 }}>
                وضعیت: <strong>{lookupResult.intakeStage || lookupResult.stage || 'ثبت‌شده'}</strong> — {lookupResult.title || lookupResult.projectTitle}
                {lookupResult.trackingToken ? (
                  <span style={{ marginRight: 8, fontFamily: 'monospace', fontSize: 11 }}>
                    (رهگیری: {lookupResult.trackingToken})
                  </span>
                ) : null}
              </div>
            )}

            {history.length > 0 && (
              <div style={{ marginTop: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, color: 'var(--t-text-faint)', marginBottom: 6 }}>
                  <History size={12} />
                  <span>آخرین ارسال‌های ثبت‌شده از این سیستم:</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 110, overflowY: 'auto' }}>
                  {history.map((h) => (
                    <div
                      key={h.code}
                      onClick={() => setLookupCode(h.code)}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 11,
                        padding: '5px 8px',
                        background: 'var(--t-bg-panel)',
                        borderRadius: 6,
                        cursor: 'pointer',
                      }}
                    >
                      <span style={{ fontFamily: 'monospace', color: 'var(--t-accent-light)' }}>{h.code}</span>
                      <span style={{ color: 'var(--t-text-soft2)' }}>{h.title}</span>
                      <span style={{ color: 'var(--t-text-faint)' }}>{h.unitsCount} قطعه</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const overlay = {
  position: 'fixed',
  inset: 0,
  zIndex: 9999,
  background: 'rgba(5, 10, 20, 0.78)',
  backdropFilter: 'blur(6px)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 16,
  fontFamily: 'inherit',
};

const modal = {
  width: 'min(620px, 96vw)',
  maxHeight: '90vh',
  background: 'var(--t-bg-modal)',
  color: 'var(--t-text)',
  borderRadius: 18,
  border: '1px solid var(--t-border-strong)',
  display: 'flex',
  flexDirection: 'column',
  overflow: 'hidden',
  boxShadow: '0 25px 60px rgba(0,0,0,0.65)',
};

const header = {
  padding: '14px 18px',
  background: 'var(--t-bg-panel)',
  borderBottom: '1px solid var(--t-border)',
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
};

const headerBadge = {
  width: 34,
  height: 34,
  borderRadius: 9,
  background: '#4338ca',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
};

const iconBtn = {
  background: 'transparent',
  border: 'none',
  color: 'var(--t-text-mute)',
  cursor: 'pointer',
  padding: 6,
};

const body = {
  padding: 16,
  overflowY: 'auto',
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
};

const sectionBox = {
  background: 'var(--t-bg-row)',
  border: '1px solid var(--t-border)',
  borderRadius: 12,
  padding: 12,
};

const grid2 = {
  display: 'grid',
  gridTemplateColumns: '1fr 1fr',
  gap: 10,
};

const label = {
  display: 'block',
  fontSize: 11,
  color: 'var(--t-text-mute)',
  marginBottom: 4,
  fontWeight: 600,
};

const input = {
  width: '100%',
  boxSizing: 'border-box',
  background: 'var(--t-bg-panel)',
  color: 'var(--t-text)',
  border: '1px solid var(--t-border-strong)',
  borderRadius: 8,
  padding: '7px 10px',
  fontSize: 12,
  outline: 'none',
};

const primaryBtn = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  background: '#4338ca',
  color: '#fff',
  border: 'none',
  borderRadius: 9,
  padding: '10px 14px',
  fontSize: 13,
  fontWeight: 700,
};

const secondaryBtn = {
  display: 'flex',
  alignItems: 'center',
  gap: 5,
  background: 'var(--t-border)',
  color: 'var(--t-text)',
  border: '1px solid var(--t-border-strong)',
  borderRadius: 8,
  padding: '7px 12px',
  fontSize: 12,
  fontWeight: 600,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
};

const miniBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  background: 'var(--t-border)',
  color: 'var(--t-text)',
  border: '1px solid var(--t-border-strong)',
  borderRadius: 6,
  padding: '2px 8px',
  fontSize: 11,
  cursor: 'pointer',
};

const errorBox = {
  marginTop: 10,
  padding: '8px 10px',
  background: 'rgba(239, 68, 68, 0.14)',
  border: '1px solid rgba(239, 68, 68, 0.4)',
  borderRadius: 8,
  color: '#fca5a5',
  fontSize: 12,
};

const successBox = {
  marginTop: 10,
  padding: '10px 12px',
  background: 'rgba(34, 197, 94, 0.14)',
  border: '1px solid rgba(34, 197, 94, 0.4)',
  borderRadius: 8,
  color: '#86efac',
  fontSize: 12,
};

export default KardoSyncModal;
