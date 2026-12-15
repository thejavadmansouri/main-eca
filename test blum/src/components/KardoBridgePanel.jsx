import React, { useEffect, useMemo, useState } from 'react';
import {
  X, Link2, LogIn, RefreshCw, Send, CheckCircle2, AlertTriangle,
  Warehouse, Package, Loader2, Trash2, ClipboardList,
} from 'lucide-react';
import { useDoorStore } from '../store/useDoorStore';
import { NumericInput } from './NumericInput';
import {
  loadSettings, saveSettings, loadToken, clearToken, login, whoAmI,
  listWarehouses, listWoodOrders, listInventoryStock, issueOrderSheets,
  getShopSettings, makeUuid, KardoApiError,
} from '../io/kardoApi';
import { buildSheetIssueLines, buildHardwareLines } from '../io/kardoMapper';
import { collectUsableOffcutsFromGroups, createKardoOffcut } from '../utils/offcutInventory';
import { currencyUnitLabel, normalizeCurrencyUnit } from '../utils/pricingEngine';

/**
 * پنل پل کاردو ERP — حواله واقعی مصرف ورق به سفارش تولید و همگام‌سازی پرتی:
 *   ۱. اتصال و احراز هویت با کاردو API
 *   ۲. انتخاب سفارش تولید مقصد (ProductionOrder) و انبار مبدا
 *   ۳. تطبیق ورق‌های مصرفی (از nestingResult زنده) با ردیف‌های موجودی واقعی و locationId
 *   ۴. تأیید درون‌صفحه‌ای (مودال ری‌اکتی) و ثبت در POST /wood-industry/orders/:id/sheets
 */
export function KardoBridgePanel({ onClose }) {
  const {
    orderList,
    nestingResult,
    catalogs,
    projectMeta,
    setProjectMeta,
    shopCurrency,
    setShopCurrency,
  } = useDoorStore();

  const [settings, setSettings] = useState(() => loadSettings());
  const [password, setPassword] = useState('');
  const [token, setToken] = useState(() => loadToken());
  const [user, setUser] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const [warehouses, setWarehouses] = useState([]);
  const [orders, setOrders] = useState([]);
  const [selectedOrderId, setSelectedOrderId] = useState(() => projectMeta?.orderId || '');
  const [stockRows, setStockRows] = useState([]);
  const [lineSelections, setLineSelections] = useState({}); // { [materialId]: { stockKey, quantity } }
  const [syncOffcuts, setSyncOffcuts] = useState(true);
  const [dryRun, setDryRun] = useState(true);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [result, setResult] = useState(null);

  const issueLines = useMemo(() => {
    const baseLines = buildSheetIssueLines({
      orderList,
      nestingResult,
      catalogs,
      stockRows,
    });
    return baseLines.map((line) => {
      const override = lineSelections[line.materialId];
      if (!override) return line;
      const matchedStock = override.stockKey
        ? stockRows.find((r) => `${r.product?.id || r.productId}::${r.location?.id || r.locationId}` === override.stockKey)
        : null;
      return {
        ...line,
        productId: matchedStock?.product?.id || matchedStock?.productId || line.productId,
        locationId: matchedStock?.location?.id || matchedStock?.locationId || line.locationId,
        locationName: matchedStock?.location?.name || matchedStock?.locationName || line.locationName,
        availableQuantity: matchedStock ? Number(matchedStock.quantity) || 0 : line.availableQuantity,
        quantity: override.quantity != null ? Math.max(1, Math.round(Number(override.quantity) || 1)) : line.quantity,
      };
    });
  }, [orderList, nestingResult, catalogs, stockRows, lineSelections]);

  const hardwareSummary = useMemo(
    () => buildHardwareLines(orderList, catalogs, { currencyUnit: shopCurrency?.panelUnit || 'TOMAN' }),
    [orderList, catalogs, shopCurrency?.panelUnit],
  );

  const updateSettings = (patch) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  };

  const loadStock = async (whId, baseUrl, activeToken) => {
    try {
      const res = await listInventoryStock(
        { warehouseId: whId || '', search: '', page: 1, limit: 200 },
        baseUrl,
        activeToken,
      );
      setStockRows(Array.isArray(res?.data) ? res.data : []);
    } catch (e) {
      setError(readError(e));
    }
  };

  const loadRefData = async (activeToken = token, baseUrl = settings.baseUrl) => {
    try {
      const [wh, ordList, shopCfg] = await Promise.all([
        listWarehouses(baseUrl),
        listWoodOrders({}, baseUrl, activeToken),
        getShopSettings(baseUrl, activeToken),
      ]);
      setWarehouses(wh);
      setOrders(ordList);
      if (shopCfg) {
        setShopCurrency?.({
          storedUnit: normalizeCurrencyUnit(shopCfg.storedUnit),
          panelUnit: normalizeCurrencyUnit(shopCfg.panelUnit),
          siteUnit: normalizeCurrencyUnit(shopCfg.siteUnit),
        });
      }

      let resolvedWhId = loadSettings().warehouseId;
      if (wh.length) {
        const valid = wh.some((w) => w.id === resolvedWhId);
        if (!valid) {
          const first = wh.find((w) => w.isActive) || wh[0];
          resolvedWhId = first.id;
          updateSettings({ warehouseId: first.id, warehouseName: first.name });
        }
      }

      if (ordList.length && !selectedOrderId) {
        const byCode = projectMeta?.orderCode
          ? ordList.find((o) => o.code === projectMeta.orderCode)
          : null;
        const picked = byCode || ordList[0];
        if (picked) {
          setSelectedOrderId(picked.id);
          setProjectMeta?.({ orderId: picked.id, orderCode: picked.code || '' });
        }
      }

      await loadStock(resolvedWhId, baseUrl, activeToken);
    } catch (e) {
      setError(readError(e));
    }
  };

  useEffect(() => {
    if (token) {
      loadRefData(token, settings.baseUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const doLogin = async () => {
    setError(''); setInfo(''); setBusy('login');
    try {
      const data = await login({
        username: settings.username,
        password,
        baseUrl: settings.baseUrl,
      });
      setToken(data.access_token);
      setUser(data.user);
      saveSettings(settings);
      setPassword('');
      setInfo(`وارد شدید: ${data.user?.fullName || data.user?.username} (${data.user?.role})`);
      await loadRefData(data.access_token, settings.baseUrl);
    } catch (e) {
      setError(readError(e));
    } finally {
      setBusy('');
    }
  };

  const doCheckToken = async () => {
    if (!token) return;
    setBusy('check');
    try {
      const me = await whoAmI(settings.baseUrl);
      setUser(me?.user || me);
      setInfo('اتصال سالم است');
      await loadRefData(token, settings.baseUrl);
    } catch (e) {
      setError(readError(e));
      if (e.status === 401) { clearToken(); setToken(null); }
    } finally {
      setBusy('');
    }
  };

  const handleRequestSubmit = () => {
    setError(''); setInfo(''); setResult(null);
    if (!token) { setError('ابتدا وارد حساب کاردو شوید.'); return; }
    if (!selectedOrderId) { setError('سفارش تولید مقصد انتخاب نشده است — ابتدا سفارش را ثبت یا انتخاب کنید.'); return; }
    if (!issueLines.length) { setError('هیچ ورق مصرفی‌ای برای حواله وجود ندارد.'); return; }

    const missingStock = issueLines.filter((l) => !l.productId || !l.locationId);
    if (!dryRun && missingStock.length > 0) {
      setError(
        `برای ${missingStock.map((m) => m.name).join('، ')} ردیف موجودی و موقعیت قفسه (locationId) در انبار انتخاب‌شده یافت نشد.`,
      );
      return;
    }

    if (!dryRun) {
      setConfirmOpen(true);
      return;
    }
    executeIssue();
  };

  const executeIssue = async () => {
    setConfirmOpen(false);
    setBusy('send');
    setError('');
    try {
      const dtos = issueLines.map((l) => ({
        requestId: makeUuid(),
        productId: l.productId,
        locationId: l.locationId,
        quantity: l.quantity,
        lengthMm: l.lengthMm,
        widthMm: l.widthMm,
        thicknessMm: l.thicknessMm,
      }));

      if (dryRun) {
        setResult({
          mode: 'dry-run',
          orderId: selectedOrderId,
          dtos,
          message: 'پیش‌نمایش حواله ورق (IssueSheetsDto) آماده است — کسر واقعی از انبار انجام نشد',
        });
        setInfo('حالت پیش‌نمایش: ساختار حواله ورق آماده و بررسی شد');
        return;
      }

      const receipts = [];
      for (const dto of dtos) {
        const res = await issueOrderSheets(selectedOrderId, dto, settings.baseUrl, token);
        receipts.push(res);
      }

      const createdOffcuts = [];
      if (syncOffcuts && Array.isArray(nestingResult?.groups)) {
        const usable = collectUsableOffcutsFromGroups(nestingResult.groups);
        for (const off of usable) {
          const offRes = await createKardoOffcut(
            { ...off, sourceOrderId: selectedOrderId },
            { baseUrl: settings.baseUrl, token },
          );
          if (offRes?.synced && offRes?.item) createdOffcuts.push(offRes.item);
        }
      }

      setResult({
        mode: 'real',
        orderId: selectedOrderId,
        receipts,
        createdOffcutsCount: createdOffcuts.length,
        message: `${receipts.length} حواله ورق برای سفارش تولید ثبت شد ✓`,
      });
      setInfo('حواله مصرف ورق و موجودی با موفقیت ثبت شد');
      await loadStock(settings.warehouseId, settings.baseUrl, token);
    } catch (e) {
      setError(readError(e));
    } finally {
      setBusy('');
    }
  };

  const logout = () => {
    clearToken();
    setToken(null);
    setUser(null);
    setInfo('خارج شدید');
  };

  const selectedOrder = orders.find((o) => o.id === selectedOrderId);
  const displayUnit = normalizeCurrencyUnit(shopCurrency?.panelUnit || 'TOMAN');

  return (
    <div style={overlay} onClick={onClose}>
      <div style={modal} onClick={(e) => e.stopPropagation()}>
        {/* هدر */}
        <div style={header}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={badge}><Link2 size={18} /></div>
            <div>
              <h3 style={{ margin: 0, fontSize: 16 }}>پل کاردو ERP — حواله واقعی ورق به سفارش</h3>
              <span style={{ fontSize: 11, color: 'var(--t-text-faint)' }}>
                کسر موجودی واقعی ورق از قفسه انبار برای سفارش تولید (POST /wood-industry/orders/:id/sheets)
              </span>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ ...statusDot, background: token ? 'var(--t-success)' : 'var(--t-text-faint2)' }} />
            <span style={{ fontSize: 11, color: 'var(--t-text-faint)' }}>
              {token ? 'متصل' : 'قطع'}
            </span>
            <button onClick={onClose} style={iconBtn}><X size={16} /></button>
          </div>
        </div>

        <div style={body}>
          {/* ۱. اتصال */}
          <section style={section}>
            <div style={sectionTitle}><LogIn size={13} /> اتصال به کاردو</div>
            <div style={row}>
              <label style={field}>
                <span style={label}>آدرس API</span>
                <input
                  value={settings.baseUrl}
                  onChange={(e) => updateSettings({ baseUrl: e.target.value })}
                  style={input}
                  placeholder="http://127.0.0.1:3000"
                />
              </label>
              <label style={field}>
                <span style={label}>نام کاربری</span>
                <input
                  value={settings.username}
                  onChange={(e) => updateSettings({ username: e.target.value })}
                  style={input}
                />
              </label>
              <label style={field}>
                <span style={label}>رمز</span>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && doLogin()}
                  style={input}
                  placeholder="رمز پنل کاردو"
                />
              </label>
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
              <button onClick={doLogin} disabled={busy === 'login' || !password} style={primaryBtn}>
                {busy === 'login' ? <Loader2 size={13} className="spin" /> : <LogIn size={13} />}
                ورود
              </button>
              {token && (
                <>
                  <button onClick={doCheckToken} disabled={busy === 'check'} style={ghostBtn}>
                    <RefreshCw size={13} /> بروزرسانی اطلاعات
                  </button>
                  <button onClick={logout} style={ghostBtn}>
                    <Trash2 size={13} /> خروج
                  </button>
                </>
              )}
            </div>
            {user && (
              <div style={hint}>
                کاربر: {user.fullName || user.username} — نقش {user.role} · واحد نمایش: {currencyUnitLabel(displayUnit)}
              </div>
            )}
          </section>

          {/* ۲. سفارش تولید مقصد و انبار مبدا */}
          <section style={section}>
            <div style={sectionTitle}><Warehouse size={13} /> سفارش تولید و انبار مبدا</div>
            <div style={row}>
              <label style={field}>
                <span style={label}>سفارش تولید مقصد (ProductionOrder)</span>
                <select
                  value={selectedOrderId}
                  onChange={(e) => {
                    const ord = orders.find((o) => o.id === e.target.value);
                    setSelectedOrderId(e.target.value);
                    if (ord) setProjectMeta?.({ orderId: ord.id, orderCode: ord.code || '' });
                  }}
                  style={select}
                >
                  <option value="">— انتخاب سفارش تولید —</option>
                  {orders.map((ord) => (
                    <option key={ord.id} value={ord.id}>
                      {ord.code} — {ord.projectTitle || ord.customerName || 'سفارش'} ({ord.intakeStage || ord.status})
                    </option>
                  ))}
                </select>
              </label>
              <label style={field}>
                <span style={label}>انبار مبدا ورق</span>
                <select
                  value={settings.warehouseId}
                  onChange={(e) => {
                    const w = warehouses.find((x) => x.id === e.target.value);
                    updateSettings({ warehouseId: e.target.value, warehouseName: w?.name || '' });
                    if (token) loadStock(e.target.value, settings.baseUrl, token);
                  }}
                  style={select}
                >
                  <option value="">— همه انبارها —</option>
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>{w.name} ({w.code})</option>
                  ))}
                </select>
              </label>
            </div>
            {token && orders.length === 0 && (
              <div style={warnBox}>
                <AlertTriangle size={13} /> سفارشی در کاردو یافت نشد — ابتدا سفارش را از «ارسال به کاردو» ثبت کنید.
              </div>
            )}
          </section>

          {/* ۳. پیش‌نمایش حواله ورق‌ها و تطبیق قفسه */}
          <section style={section}>
            <div style={sectionTitle}>
              <Package size={13} /> حواله مصرف ورق‌ها ({nestingResult?.groups?.length ? 'بر اساس نستینگ زنده' : 'برآورد مساحت'})
            </div>
            {issueLines.length === 0 ? (
              <div style={hint}>هنوز قطعه‌ای در لیست سفارش نیست.</div>
            ) : (
              <table style={table}>
                <thead>
                  <tr>
                    <th style={th}>متریال</th>
                    <th style={th}>ابعاد ورق (mm)</th>
                    <th style={th}>تعداد</th>
                    <th style={th}>قفسه / موجودی انبار (locationId)</th>
                  </tr>
                </thead>
                <tbody>
                  {issueLines.map((l) => {
                    const selKey = l.productId && l.locationId ? `${l.productId}::${l.locationId}` : '';
                    return (
                      <tr key={l.materialId} style={tr}>
                        <td style={td}>
                          <div>{l.name}</div>
                          <div style={{ fontSize: 10, fontFamily: 'monospace', color: 'var(--t-text-faint)' }}>{l.sku}</div>
                        </td>
                        <td style={td} dir="ltr">{l.lengthMm}×{l.widthMm}×{l.thicknessMm}</td>
                        <td style={td}>
                          <NumericInput
                            min={1}
                            value={l.quantity}
                            onChange={(val) => setLineSelections((prev) => ({
                              ...prev,
                              [l.materialId]: { ...prev[l.materialId], quantity: val },
                            }))}
                            style={{ ...input, width: 64, textAlign: 'center', padding: '4px 6px' }}
                          />
                        </td>
                        <td style={td}>
                          <select
                            value={selKey}
                            onChange={(e) => setLineSelections((prev) => ({
                              ...prev,
                              [l.materialId]: { ...prev[l.materialId], stockKey: e.target.value },
                            }))}
                            style={select}
                          >
                            <option value="">— انتخاب کالا و قفسه انبار —</option>
                            {stockRows.map((r) => {
                              const k = `${r.product?.id || r.productId}::${r.location?.id || r.locationId}`;
                              return (
                                <option key={`${r.id}-${k}`} value={k}>
                                  {r.product?.name || r.product?.sku} — قفسه: {r.location?.name || 'اصلی'} (موجودی: {r.quantity})
                                </option>
                              );
                            })}
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {hardwareSummary.length > 0 && (
              <div style={{ marginTop: 10, fontSize: 11, color: 'var(--t-text-mute)', display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <ClipboardList size={13} />
                <span>خلاصه یراق سفارش (برای تحویل PICK):</span>
                {hardwareSummary.map((h) => (
                  <span key={h.sku} style={{ background: 'var(--t-bg-app)', border: '1px solid var(--t-border)', borderRadius: 6, padding: '2px 7px' }}>
                    {h.name}: {h.quantity} {h.unit}
                  </span>
                ))}
              </div>
            )}
          </section>

          {/* ۴. ارسال */}
          <section style={{ ...section, borderColor: dryRun ? 'var(--t-border)' : 'var(--t-warning)' }}>
            <div style={sectionTitle}><Send size={13} /> صدور حواله ورق</div>
            <label style={toggleRow}>
              <input type="checkbox" checked={syncOffcuts} onChange={(e) => setSyncOffcuts(e.target.checked)} />
              <span>ثبت خودکار پرتی‌های مفید نستینگ در انبار پرتی کاردو (/wood-industry/offcuts)</span>
            </label>
            <label style={toggleRow}>
              <input type="checkbox" checked={dryRun} onChange={(e) => setDryRun(e.target.checked)} />
              <span>حالت پیش‌نمایش (بدون کسر واقعی از انبار)</span>
            </label>
            <button
              onClick={handleRequestSubmit}
              disabled={busy === 'send' || !token || !issueLines.length}
              style={dryRun ? primaryBtn : dangerBtn}
            >
              {busy === 'send' ? <Loader2 size={14} className="spin" /> : <Send size={14} />}
              {dryRun ? 'پیش‌نمایش حواله ورق' : 'ثبت واقعی حواله مصرف ورق در کاردو'}
            </button>
          </section>

          {error && <div style={errorBox}><AlertTriangle size={14} /> {error}</div>}
          {info && !error && <div style={successBox}><CheckCircle2 size={14} /> {info}</div>}

          {result && (
            <div style={resultBox}>
              <div style={{ fontWeight: 700, marginBottom: 6, color: 'var(--t-success-light)' }}>
                {result.message}
              </div>
              {result.createdOffcutsCount > 0 && (
                <div style={{ fontSize: 11, marginBottom: 4 }}>
                  پرتی‌های ثبت‌شده در کاردو: {result.createdOffcutsCount} مورد
                </div>
              )}
              <pre style={pre}>
                {JSON.stringify(result.mode === 'real' ? result.receipts : result.dtos, null, 2).slice(0, 900)}
              </pre>
            </div>
          )}
        </div>

        {/* مودال تأیید درون‌صفحه‌ای */}
        {confirmOpen && (
          <div style={confirmBackdrop} onClick={() => setConfirmOpen(false)}>
            <div style={confirmCard} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, color: 'var(--t-warning-light)', fontWeight: 800 }}>
                <AlertTriangle size={18} />
                <span>تأیید ثبت حواله واقعی مصرف ورق</span>
              </div>
              <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--t-text-soft2)', lineHeight: 1.7 }}>
                این عملیات <strong>{issueLines.length}</strong> ردیف ورق را از موجودی قفسه انبار کسر کرده و به سفارش{' '}
                <strong dir="ltr">{selectedOrder?.code || selectedOrderId}</strong> تخصیص می‌دهد. ادامه می‌دهید؟
              </p>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" onClick={() => setConfirmOpen(false)} style={ghostBtn}>
                  انصراف
                </button>
                <button type="button" onClick={executeIssue} style={dangerBtn}>
                  تأیید و ثبت نهایی
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function readError(e) {
  if (e instanceof KardoApiError) return e.message;
  return String(e?.message || e);
}

/* ── استایل‌ها ── */
const overlay = {
  position: 'fixed', inset: 0, background: 'rgba(2,6,23,0.78)', zIndex: 1150,
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  direction: 'rtl', fontFamily: 'inherit',
};
const modal = {
  width: 'min(980px, 96vw)', maxHeight: '92vh', background: 'var(--t-bg-modal)',
  border: '1px solid var(--t-border)', borderRadius: 14, display: 'flex',
  flexDirection: 'column', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.55)',
  position: 'relative',
};
const header = {
  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
  padding: '14px 18px', borderBottom: '1px solid var(--t-border)',
  position: 'sticky', top: 0, background: 'var(--t-bg-modal)', zIndex: 5,
};
const badge = {
  width: 34, height: 34, borderRadius: 8, background: 'var(--t-accent)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff',
};
const statusDot = { width: 8, height: 8, borderRadius: 999, display: 'inline-block' };
const body = { padding: 16, display: 'flex', flexDirection: 'column', gap: 12 };
const section = {
  background: 'var(--t-bg-panel)', border: '1px solid var(--t-border)',
  borderRadius: 10, padding: 12,
};
const sectionTitle = {
  display: 'flex', alignItems: 'center', gap: 6, fontSize: 12,
  fontWeight: 700, color: 'var(--t-accent-light)', marginBottom: 10,
};
const row = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 8 };
const field = { display: 'flex', flexDirection: 'column', gap: 3 };
const label = { fontSize: 10.5, color: 'var(--t-text-faint)' };
const input = {
  background: 'var(--t-bg-app)', border: '1px solid var(--t-border-strong)',
  borderRadius: 6, color: 'var(--t-text-soft)', padding: '7px 9px',
  fontSize: 11.5, outline: 'none',
};
const select = { ...input, cursor: 'pointer' };
const primaryBtn = {
  display: 'inline-flex', alignItems: 'center', gap: 6, background: 'var(--t-accent)',
  color: '#fff', border: 'none', borderRadius: 7, padding: '8px 16px',
  fontSize: 12, fontWeight: 700, cursor: 'pointer',
};
const dangerBtn = {
  display: 'inline-flex', alignItems: 'center', gap: 6, background: 'var(--t-warning)',
  color: '#fff', border: 'none', borderRadius: 7, padding: '8px 16px',
  fontSize: 12, fontWeight: 700, cursor: 'pointer',
};
const ghostBtn = {
  display: 'inline-flex', alignItems: 'center', gap: 5, background: 'var(--t-bg-row2)',
  color: 'var(--t-text-soft2)', border: '1px solid var(--t-border-strong)',
  borderRadius: 7, padding: '7px 12px', fontSize: 11.5, cursor: 'pointer',
};
const hint = { fontSize: 10.5, color: 'var(--t-text-mute)', marginTop: 8 };
const warnBox = {
  display: 'flex', alignItems: 'center', gap: 6, marginTop: 8,
  background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.35)',
  borderRadius: 7, padding: '7px 10px', fontSize: 11, color: 'var(--t-warning-light)',
};
const table = { width: '100%', borderCollapse: 'collapse', fontSize: 11 };
const th = {
  textAlign: 'right', color: 'var(--t-text-faint)', fontWeight: 600,
  padding: '5px 7px', borderBottom: '1px solid var(--t-border)',
};
const tr = { borderBottom: '1px solid var(--t-border-soft)' };
const td = { color: 'var(--t-text-soft2)', padding: '5px 7px' };
const toggleRow = {
  display: 'flex', alignItems: 'center', gap: 8, fontSize: 11.5,
  color: 'var(--t-text-soft2)', marginBottom: 10, cursor: 'pointer',
};
const errorBox = {
  display: 'flex', alignItems: 'center', gap: 8,
  background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.4)',
  borderRadius: 8, padding: '9px 12px', fontSize: 11.5, color: 'var(--t-danger-light)',
};
const successBox = {
  display: 'flex', alignItems: 'center', gap: 8,
  background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.35)',
  borderRadius: 8, padding: '9px 12px', fontSize: 11.5, color: 'var(--t-success-light)',
};
const resultBox = {
  background: 'var(--t-bg-panel)', border: '1px solid var(--t-success)',
  borderRadius: 10, padding: 12, fontSize: 11.5,
};
const pre = {
  background: 'var(--t-bg-app)', borderRadius: 6, padding: 10,
  fontSize: 10, color: 'var(--t-text-mute)', maxHeight: 220,
  overflow: 'auto', direction: 'ltr', textAlign: 'left', margin: 0,
};
const iconBtn = {
  background: 'var(--t-bg-panel)', border: '1px solid var(--t-border-strong)',
  color: 'var(--t-text-soft2)', width: 30, height: 30, borderRadius: 6,
  cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
};
const confirmBackdrop = {
  position: 'fixed', inset: 0, background: 'rgba(2,6,23,0.75)', zIndex: 1200,
  display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
};
const confirmCard = {
  width: 'min(440px, 95vw)', background: 'var(--t-bg-modal)',
  border: '1px solid var(--t-warning)', borderRadius: 12, padding: 16,
  boxShadow: '0 20px 50px rgba(0,0,0,0.6)',
};

export default KardoBridgePanel;
