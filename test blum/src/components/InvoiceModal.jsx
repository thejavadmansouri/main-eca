import React, { useMemo, useState } from 'react';
import { useDoorStore } from '../store/useDoorStore';
import {
  calculateProjectPricing,
  getSavedTariffs,
  convertCurrencyAmount,
  currencyUnitLabel,
  normalizeCurrencyUnit,
} from '../utils/pricingEngine';
import { optimizeMultiMaterial, getInventoryOffcuts } from '../utils/offcutInventory';
import { MATERIALS_CATALOG } from '../utils/materialsConfig';
import {
  Printer,
  X,
  FileText,
  ShieldCheck,
  Settings,
} from 'lucide-react';

export function InvoiceModal({
  onClose,
  onOpenTariffs,
  customerName: propCustomerName,
  customerPhone: propCustomerPhone,
  customerCity: propCustomerCity,
  projectTitle: propProjectTitle,
  currencyUnit: propCurrencyUnit,
}) {
  const {
    orderList,
    nestingResult,
    catalogs,
    projectMeta,
    setProjectMeta,
    shopCurrency,
    setShopCurrency,
  } = useDoorStore();
  const [viewMode, setViewMode] = useState('customer'); // 'customer' | 'workshop'
  const [invoiceMeta] = useState(() => ({
    currentDate: new Date().toLocaleDateString('fa-IR'),
    invoiceNumber: `INV-${Date.now().toString().slice(-6)}`,
  }));

  const activeUnit = normalizeCurrencyUnit(
    propCurrencyUnit || shopCurrency?.panelUnit || shopCurrency?.storedUnit || 'TOMAN'
  );
  const unitLabel = currencyUnitLabel(activeUnit);
  const shortUnitLabel = activeUnit === 'RIAL' ? 'ر' : 'ت';

  const resolvedCustomerName = (propCustomerName ?? projectMeta?.customerName ?? '').trim();
  const resolvedCustomerPhone = (propCustomerPhone ?? projectMeta?.customerPhone ?? '').trim();
  const resolvedCustomerCity = (propCustomerCity ?? projectMeta?.customerCity ?? '').trim();
  const resolvedProjectTitle = (propProjectTitle ?? projectMeta?.projectTitle ?? '').trim();

  const effectiveNesting = useMemo(() => {
    if (nestingResult?.groups?.length && (!nestingResult.source || nestingResult.source === 'all')) {
      return nestingResult;
    }
    const allParts = [];
    orderList.forEach((item) => {
      if (item.parts && Array.isArray(item.parts)) {
        const qty = item.quantity || 1;
        item.parts.forEach((p) => {
          allParts.push({ ...p, count: (p.count || 1) * qty });
        });
      }
    });
    if (!allParts.length) return null;
    const mergedCatalog = { ...MATERIALS_CATALOG };
    (catalogs?.materials || []).forEach((m) => {
      if (m?.id) mergedCatalog[m.id] = { ...mergedCatalog[m.id], ...m };
    });
    return optimizeMultiMaterial(allParts, {
      catalog: mergedCatalog,
      inventoryOffcuts: getInventoryOffcuts(),
    });
  }, [nestingResult, orderList, catalogs]);

  const tariffs = getSavedTariffs();
  const pricing = calculateProjectPricing(orderList, effectiveNesting, tariffs, {
    currencyUnit: activeUnit,
  });
  const convRate = (n) => convertCurrencyAmount(n, 'TOMAN', activeUnit);

  const handlePrint = () => {
    window.print();
  };

  const { currentDate, invoiceNumber } = invoiceMeta;

  return (
    <div className="print-modal-overlay" style={overlayStyle}>
      <div className="print-modal-sheet" style={modalContainer}>
        {/* نوار ابزار بالای مدال */}
        <div className="no-print" style={modalHeader}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={iconBadge}>
              <FileText size={18} color="#fff" />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: 16, color: '#f8fafc', fontWeight: 700 }}>
                سیستم مالی، فاکتور رسمی و قیمت تمام‌شده کارگاه
              </h3>
              <span style={{ fontSize: 11, color: '#94a3b8' }}>
                محاسبه مستقیم بر اساس تعداد ورق‌های Nesting، اجرت‌های کارگاهی و جدول BOM
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={switchContainer}>
              <button
                type="button"
                onClick={() => setShopCurrency?.({ panelUnit: 'TOMAN' })}
                style={{
                  ...switchBtn,
                  background: activeUnit === 'TOMAN' ? '#059669' : 'transparent',
                  color: activeUnit === 'TOMAN' ? '#fff' : '#94a3b8',
                }}
              >
                تومان
              </button>
              <button
                type="button"
                onClick={() => setShopCurrency?.({ panelUnit: 'RIAL' })}
                style={{
                  ...switchBtn,
                  background: activeUnit === 'RIAL' ? '#059669' : 'transparent',
                  color: activeUnit === 'RIAL' ? '#fff' : '#94a3b8',
                }}
              >
                ریال
              </button>
            </div>

            {/* کلید جابجایی دو نمایه */}
            <div style={switchContainer}>
              <button
                onClick={() => setViewMode('customer')}
                style={{
                  ...switchBtn,
                  background: viewMode === 'customer' ? '#0284c7' : 'transparent',
                  color: viewMode === 'customer' ? '#fff' : '#94a3b8',
                }}
              >
                فاکتور رسمی مشتری
              </button>
              <button
                onClick={() => setViewMode('workshop')}
                style={{
                  ...switchBtn,
                  background: viewMode === 'workshop' ? '#0d9488' : 'transparent',
                  color: viewMode === 'workshop' ? '#fff' : '#94a3b8',
                }}
              >
                آنالیز بهای تمام‌شده کارگاه
              </button>
            </div>

            {onOpenTariffs && (
              <button onClick={onOpenTariffs} style={tariffsBtnStyle} title="ویرایش تعرفه‌های کارگاه">
                <Settings size={14} />
                <span>تنظیم تعرفه‌ها</span>
              </button>
            )}

            <button onClick={handlePrint} style={printBtnStyle}>
              <Printer size={15} />
              <span>چاپ فاکتور</span>
            </button>

            <button onClick={onClose} style={closeBtnStyle}>
              <X size={18} />
            </button>
          </div>
        </div>

        {/* برگه چاپ‌پذیر */}
        <div className="print-paper-body" style={paperStyle}>
          {/* ======================= نمایه ۱: فاکتور رسمی مشتری ======================= */}
          {viewMode === 'customer' ? (
            <div>
              {/* سربرگ فاکتور */}
              <div style={invoiceHeader}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 20, color: '#0f172a', fontWeight: 800 }}>
                    فاکتور رسمی فروش و قرارداد ساخت کابینت
                  </h2>
                  <span style={{ fontSize: 12, color: '#475569' }}>
                    کارگاه طراحی و تولید مصنوعات چوبی و MDF (کاردو AI / Kardo AI)
                  </span>
                </div>
                <div style={{ textAlign: 'left', fontSize: 12, color: '#334155' }}>
                  <div>شماره فاکتور: <strong>{invoiceNumber}</strong></div>
                  <div>تاریخ صدور: <strong>{currentDate}</strong></div>
                  <div>اعتبار فاکتور: <strong>۷ روز کاری</strong></div>
                </div>
              </div>

              <hr style={{ border: 'none', borderTop: '2px solid #0284c7', margin: '14px 0' }} />

              {/* مشخصات کارفرما و پروژه */}
              <div style={clientInfoBox}>
                <div>
                  نام کارفرما / مشتری:{' '}
                  <strong style={{ marginLeft: 6 }}>{resolvedCustomerName || '—'}</strong>
                  {resolvedCustomerPhone ? <span dir="ltr" style={{ color: '#475569' }}>({resolvedCustomerPhone})</span> : null}
                  {!propCustomerName && (
                    <input
                      className="no-print"
                      type="text"
                      value={projectMeta?.customerName || ''}
                      onChange={(e) => setProjectMeta?.({ customerName: e.target.value })}
                      placeholder="نام مشتری..."
                      style={{ marginRight: 6, padding: '2px 6px', fontSize: 11, border: '1px solid #cbd5e1', borderRadius: 4, width: 120 }}
                    />
                  )}
                </div>
                <div>
                  محل پروژه: <strong>{resolvedCustomerCity || '—'}</strong>
                  {!propCustomerCity && (
                    <input
                      className="no-print"
                      type="text"
                      value={projectMeta?.customerCity || ''}
                      onChange={(e) => setProjectMeta?.({ customerCity: e.target.value })}
                      placeholder="شهر / آدرس..."
                      style={{ marginRight: 6, padding: '2px 6px', fontSize: 11, border: '1px solid #cbd5e1', borderRadius: 4, width: 110 }}
                    />
                  )}
                </div>
                <div>
                  پروژه: <strong>{resolvedProjectTitle || projectMeta?.orderCode || '—'}</strong>
                </div>
              </div>

              {/* جدول اقلام */}
              <h4 style={sectionTitle}>۱. مشخصات یونیت‌ها و ردیف‌های پروژه</h4>
              <table style={tableStyle}>
                <thead>
                  <tr style={thRowStyle}>
                    <th style={thStyle}>ردیف</th>
                    <th style={thStyle}>شرح یونیت / سفارش</th>
                    <th style={thStyle}>سبک و مدل</th>
                    <th style={thStyle}>ابعاد (W×H×D)</th>
                    <th style={thStyle}>تعداد</th>
                    <th style={thStyle}>مساحت (m²)</th>
                    <th style={thStyle}>مبلغ کل ({unitLabel})</th>
                  </tr>
                </thead>
                <tbody>
                  {orderList.length === 0 ? (
                    <tr>
                      <td colSpan="7" style={{ ...tdStyle, color: '#94a3b8', padding: 24 }}>
                        هیچ یونیتی در لیست سفارش ثبت نشده است. از نوار طراحی یونیت را به سفارش اضافه نمایید.
                      </td>
                    </tr>
                  ) : (
                    orderList.map((item, idx) => (
                      <tr key={item.id} style={trStyle}>
                        <td style={tdStyle}>{idx + 1}</td>
                        <td style={tdStyle}><strong>{item.title || item.style}</strong></td>
                        <td style={tdStyle}>{item.style || 'استاندارد'}</td>
                        <td style={tdStyle}>{item.width} × {item.height} × {item.depth || item.thickness}</td>
                        <td style={tdStyle}>{item.quantity || 1} عدد</td>
                        <td style={tdStyle}>{(item.totalArea || 0).toFixed(2)}</td>
                        <td style={tdStyle}><strong>{convRate(item.totalPrice || 0).toLocaleString('fa-IR')}</strong></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>

              {/* خلاصه مالی قرارداد */}
              <h4 style={{ ...sectionTitle, marginTop: 24 }}>۲. خلاصه مبالغ و شرایط پرداخت</h4>
              <div style={financialSummaryGrid}>
                <div style={summaryRow}>
                  <span>مجموع هزینه ساخت و تولید در کارگاه:</span>
                  <strong>{pricing.customerInvoice.fabricationSubtotal.toLocaleString('fa-IR')} {unitLabel}</strong>
                </div>

                <div style={summaryRow}>
                  <span>اجرت حمل، بارگیری، طبقات و نصب کامل در محل ({pricing.customerInvoice.installationPercent}٪):</span>
                  <strong>{pricing.customerInvoice.installationFee.toLocaleString('fa-IR')} {unitLabel}</strong>
                </div>

                {pricing.customerInvoice.transportCost > 0 && (
                  <div style={summaryRow}>
                    <span>کرایه خودروی حمل به پروژه:</span>
                    <strong>{pricing.customerInvoice.transportCost.toLocaleString('fa-IR')} {unitLabel}</strong>
                  </div>
                )}

                {pricing.customerInvoice.discountAmount > 0 && (
                  <div style={{ ...summaryRow, color: '#dc2626' }}>
                    <span>تخفیف ویژه همکاری:</span>
                    <strong>- {pricing.customerInvoice.discountAmount.toLocaleString('fa-IR')} {unitLabel}</strong>
                  </div>
                )}

                <div style={finalTotalBanner}>
                  <div>
                    <span style={{ fontSize: 13, color: '#475569' }}>مبلغ کل قرارداد و فاکتور نهایی:</span>
                    <div style={{ fontSize: 20, fontWeight: 900, color: '#059669' }}>
                      {pricing.customerInvoice.finalPayableTotal.toLocaleString('fa-IR')} {unitLabel}
                    </div>
                  </div>

                  <div style={{ textAlign: 'left', borderRight: '1px solid #cbd5e1', paddingRight: 20 }}>
                    <div style={{ fontSize: 12, color: '#1e293b' }}>
                      پیش‌پرداخت بیعانه ({pricing.customerInvoice.advancePercent}٪):{' '}
                      <strong style={{ color: '#0284c7' }}>
                        {pricing.customerInvoice.advancePaymentAmount.toLocaleString('fa-IR')} {unitLabel}
                      </strong>
                    </div>
                    <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
                      مانده حساب هنگام تحویل و نصب:{' '}
                      <strong style={{ color: '#0f172a' }}>
                        {pricing.customerInvoice.remainingBalance.toLocaleString('fa-IR')} {unitLabel}
                      </strong>
                    </div>
                  </div>
                </div>
              </div>

              {/* شرایط حقوقی و ضمانت کارگاه */}
              <div style={termsBox}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 'bold', color: '#0f172a', marginBottom: 6 }}>
                  <ShieldCheck size={16} color="#059669" />
                  <span>شرایط و تعهدات رسمی کارگاه تولیدی:</span>
                </div>
                <ul style={{ margin: 0, paddingRight: 20, fontSize: 11, color: '#475569', lineHeight: 1.8 }}>
                  <li>کلیه یراق‌آلات پمپی و آرام‌بند به کار رفته دارای ۵ سال گارانتی تعویض بی قید و شرط کارگاه می‌باشند.</li>
                  <li>نوارکاری لبه‌های بدنه با دستگاه تمام‌اتوماتیک لبه‌چسبان صنعتی و چسب حرارتی هنکل ضدآب انجام شده است.</li>
                  <li>زمان تحویل سفارش پس از واریز بیعانه پیش‌پرداخت و تایید نهایی نقشه‌ها حداکثر ۷ الی ۱۰ روز کاری می‌باشد.</li>
                  <li>آماده‌سازی محل نصب (لوله کشی آب، فاضلاب و سیم‌کشی برق) پیش از حضور تیم نصب بر عهده کارفرمای محترم است.</li>
                </ul>
              </div>

              {/* محل امضا و تایید */}
              <div style={signatureRow}>
                <div style={signBox}>
                  <div>امضای کارفرمای محترم / تایید طرح</div>
                  <div style={{ height: 45 }}></div>
                  <div style={{ fontSize: 10, color: '#94a3b8' }}>تاریخ و امضا</div>
                </div>
                <div style={signBox}>
                  <div>امضا و مهر رسمی مدیریت کارگاه</div>
                  <div style={{ height: 45 }}></div>
                  <div style={{ fontSize: 10, color: '#94a3b8' }}>تایید ساخت و صدور ضمانت</div>
                </div>
              </div>
            </div>
          ) : (
            /* ======================= نمایه ۲: آنالیز مالی و قیمت تمام‌شده کارگاه ======================= */
            <div>
              <div style={invoiceHeader}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 20, color: '#0f172a', fontWeight: 800 }}>
                    آنالیز بهای تمام‌شده مستقیم، اجرت‌ها و حاشیه سود کارگاه
                  </h2>
                  <span style={{ fontSize: 12, color: '#64748b' }}>
                    گزارش محرمانه مهندسی تولید و مدیریت مالی کارگاه
                  </span>
                </div>
                <div style={{ textAlign: 'left', fontSize: 12, color: '#334155' }}>
                  <div>تعداد کل ورق‌های Nesting: <strong>{pricing.metrics.totalSheetsCount} ورق</strong></div>
                  <div>متراژ نوار PVC: <strong>{(pricing.metrics.totalPvc1mmMeters + pricing.metrics.totalPvc2mmMeters).toFixed(1)} متر</strong></div>
                </div>
              </div>

              <hr style={{ border: 'none', borderTop: '2px solid #0d9488', margin: '14px 0' }} />

              {/* ۱. تفکیک هزینه مصالح ورق خام */}
              <h4 style={sectionTitle}>۱. هزینه ورق خام مصرفی (بر اساس چیدمان واقعی Nesting)</h4>
              <table style={tableStyle}>
                <thead>
                  <tr style={thRowStyle}>
                    <th style={thStyle}>نوع ورق</th>
                    <th style={thStyle}>تعداد ورق واقعی</th>
                    <th style={thStyle}>نرخ خرید هر ورق ({unitLabel})</th>
                    <th style={thStyle}>مساحت خالص (m²)</th>
                    <th style={thStyle}>جمع کل هزینه خرید ({unitLabel})</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(pricing.sheetUsage).map(([matKey, val]) => (
                    <tr key={matKey} style={trStyle}>
                      <td style={tdStyle}>
                        <strong>
                          {matKey === 'white_16'
                            ? 'ام‌دی‌اف سفید صابونی ۱۶ میل'
                            : matKey === 'oak_18'
                            ? 'روکش بلوط ۱۸ میل'
                            : matKey === 'fiber_4'
                            ? 'فیبر پشت ۳ یا ۴ میل'
                            : matKey}
                        </strong>
                      </td>
                      <td style={tdStyle}>{val.sheetCount} ورق</td>
                      <td style={tdStyle}>{val.pricePerSheet.toLocaleString('fa-IR')}</td>
                      <td style={tdStyle}>{val.area.toFixed(2)}</td>
                      <td style={tdStyle}><strong>{val.totalCost.toLocaleString('fa-IR')}</strong></td>
                    </tr>
                  ))}
                  <tr style={{ background: '#f8fafc', fontWeight: 'bold' }}>
                    <td colSpan="4" style={tdStyle}>جمع هزینه ورق‌های مصرفی:</td>
                    <td style={{ ...tdStyle, color: '#0284c7' }}>
                      {pricing.totalSheetMaterialsCost.toLocaleString('fa-IR')} {unitLabel}
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* ۲. جدول اجرت‌های کارگاهی */}
              <h4 style={{ ...sectionTitle, marginTop: 20 }}>۲. هزینه خدمات و اجرت‌های کارگاهی (Wages)</h4>
              <table style={tableStyle}>
                <thead>
                  <tr style={thRowStyle}>
                    <th style={thStyle}>شرح خدمت</th>
                    <th style={thStyle}>مقدار کار</th>
                    <th style={thStyle}>نرخ تعرفه</th>
                    <th style={thStyle}>مبلغ کل اجرت ({unitLabel})</th>
                  </tr>
                </thead>
                <tbody>
                  <tr style={trStyle}>
                    <td style={tdStyle}>اجرت برش پانل‌بر / دورکن</td>
                    <td style={tdStyle}>{pricing.metrics.totalSheetsCount} ورق</td>
                    <td style={tdStyle}>{convRate(tariffs.workshopServices.cutPerSheet).toLocaleString('fa-IR')} / ورق</td>
                    <td style={tdStyle}>{pricing.servicesBreakdown.cutFee.toLocaleString('fa-IR')}</td>
                  </tr>
                  <tr style={trStyle}>
                    <td style={tdStyle}>نوار پی‌وی‌سی ۲ میل (با ۱۵٪ پرتی)</td>
                    <td style={tdStyle}>{pricing.metrics.totalPvc2mmEffective.toFixed(1)} متر</td>
                    <td style={tdStyle}>{convRate(tariffs.workshopServices.pvc2mmPerMeter).toLocaleString('fa-IR')} / متر</td>
                    <td style={tdStyle}>{pricing.servicesBreakdown.pvc2mmFee.toLocaleString('fa-IR')}</td>
                  </tr>
                  <tr style={trStyle}>
                    <td style={tdStyle}>نوار پی‌وی‌سی ۱ میل بدنه (با ۱۵٪ پرتی)</td>
                    <td style={tdStyle}>{pricing.metrics.totalPvc1mmEffective.toFixed(1)} متر</td>
                    <td style={tdStyle}>{convRate(tariffs.workshopServices.pvc1mmPerMeter).toLocaleString('fa-IR')} / متر</td>
                    <td style={tdStyle}>{pricing.servicesBreakdown.pvc1mmFee.toLocaleString('fa-IR')}</td>
                  </tr>
                  {pricing.servicesBreakdown.cncFee > 0 && (
                    <tr style={trStyle}>
                      <td style={tdStyle}>ماشین‌کاری CNC درب‌های ابزارخورده</td>
                      <td style={tdStyle}>{pricing.metrics.totalCncDoorArea.toFixed(2)} m²</td>
                      <td style={tdStyle}>{convRate(tariffs.workshopServices.cncDoorPerSqm).toLocaleString('fa-IR')} / m²</td>
                      <td style={tdStyle}>{pricing.servicesBreakdown.cncFee.toLocaleString('fa-IR')}</td>
                    </tr>
                  )}
                  {pricing.servicesBreakdown.vacuumFee > 0 && (
                    <tr style={trStyle}>
                      <td style={tdStyle}>سنباده و روکش وکیوم / رنگ درب‌ها</td>
                      <td style={tdStyle}>{pricing.metrics.totalSandingVacuumArea.toFixed(2)} m²</td>
                      <td style={tdStyle}>{convRate(tariffs.workshopServices.sandingVacuumPerSqm).toLocaleString('fa-IR')} / m²</td>
                      <td style={tdStyle}>{pricing.servicesBreakdown.vacuumFee.toLocaleString('fa-IR')}</td>
                    </tr>
                  )}
                  <tr style={{ background: '#f8fafc', fontWeight: 'bold' }}>
                    <td colSpan="3" style={tdStyle}>جمع کل اجرت‌های خدمات کارگاهی:</td>
                    <td style={{ ...tdStyle, color: '#0d9488' }}>
                      {pricing.servicesBreakdown.totalServicesCost.toLocaleString('fa-IR')} {unitLabel}
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* ۳. جدول یراق‌آلات (BOM) */}
              <h4 style={{ ...sectionTitle, marginTop: 20 }}>۳. هزینه یراق‌آلات مصرفی پروژه (BOM)</h4>
              <div style={bomGrid}>
                <div style={bomItem}>
                  <span>لولا آرام‌بند:</span>
                  <strong>{pricing.metrics.totalHinges} عدد ({pricing.hardwareBreakdown.hingesCost.toLocaleString('fa-IR')} {shortUnitLabel})</strong>
                </div>
                <div style={bomItem}>
                  <span>ریل تاندم کشو:</span>
                  <strong>{pricing.metrics.totalDrawers} جفت ({pricing.hardwareBreakdown.drawersCost.toLocaleString('fa-IR')} {shortUnitLabel})</strong>
                </div>
                <div style={bomItem}>
                  <span>پایه‌های رگلاژی:</span>
                  <strong>{pricing.metrics.totalLegs} عدد ({pricing.hardwareBreakdown.legsCost.toLocaleString('fa-IR')} {shortUnitLabel})</strong>
                </div>
                <div style={bomItem}>
                  <span>دستگیره‌ها:</span>
                  <strong>{pricing.metrics.totalHandles} عدد ({pricing.hardwareBreakdown.handlesCost.toLocaleString('fa-IR')} {shortUnitLabel})</strong>
                </div>
                <div style={{ ...bomItem, background: '#f0fdf4', borderColor: '#bbf7d0' }}>
                  <span>جمع یراق‌آلات:</span>
                  <strong style={{ color: '#059669' }}>{pricing.hardwareBreakdown.totalHardwareCost.toLocaleString('fa-IR')} {unitLabel}</strong>
                </div>
              </div>

              {/* ۴. کارت تجمیع سود و بهای تمام‌شده کارگاه */}
              <div style={workshopProfitBox}>
                <div style={profitRow}>
                  <span>۱. جمع بهای تمام‌شده مستقیم (ورق + اجرت + یراق):</span>
                  <strong>{pricing.workshopAnalysis.directWorkshopCost.toLocaleString('fa-IR')} {unitLabel}</strong>
                </div>
                <div style={profitRow}>
                  <span>۲. هزینه استهلاک، چسب، پیچ و سربار کارگاه ({pricing.workshopAnalysis.overheadPercent}٪):</span>
                  <strong>{pricing.workshopAnalysis.overheadCost.toLocaleString('fa-IR')} {unitLabel}</strong>
                </div>
                <div style={{ ...profitRow, borderTop: '1px solid #cbd5e1', paddingTop: 8 }}>
                  <span style={{ fontWeight: 'bold' }}>بهای تمام‌شده کل کارگاه:</span>
                  <strong>{pricing.workshopAnalysis.totalInternalCost.toLocaleString('fa-IR')} {unitLabel}</strong>
                </div>
                <div style={{ ...profitRow, color: '#059669', fontSize: 15, fontWeight: 'bold' }}>
                  <span>سود خالص کارگاه از این پروژه ({pricing.workshopAnalysis.profitMarginPercent}٪ سود خالص):</span>
                  <span style={{ fontSize: 18 }}>+ {pricing.workshopAnalysis.profitAmount.toLocaleString('fa-IR')} {unitLabel}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const overlayStyle = {
  position: 'fixed',
  top: 0,
  left: 0,
  width: '100vw',
  height: '100vh',
  background: 'rgba(0, 0, 0, 0.75)',
  backdropFilter: 'blur(6px)',
  zIndex: 1000,
  display: 'flex',
  justifyContent: 'center',
  alignItems: 'center',
  direction: 'rtl',
  fontFamily: 'inherit',
};

const modalContainer = {
  width: '920px',
  maxHeight: '92vh',
  background: '#0f172a',
  borderRadius: 12,
  border: '1px solid #334155',
  display: 'flex',
  flexDirection: 'column',
  overflow: 'hidden',
  boxShadow: '0 10px 40px rgba(0,0,0,0.6)',
};

const modalHeader = {
  padding: '12px 20px',
  background: '#0d1322',
  borderBottom: '1px solid #1e293b',
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
};

const iconBadge = {
  width: 34,
  height: 34,
  borderRadius: 8,
  background: 'linear-gradient(135deg, #0284c7, #0ea5e9)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
};

const switchContainer = {
  display: 'flex',
  background: '#1e293b',
  padding: 3,
  borderRadius: 8,
  border: '1px solid #334155',
  gap: 2,
};

const switchBtn = {
  padding: '5px 12px',
  borderRadius: 6,
  border: 'none',
  fontSize: 12,
  fontWeight: 'bold',
  cursor: 'pointer',
  transition: 'all 0.2s ease',
};

const tariffsBtnStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: 5,
  padding: '6px 12px',
  background: '#1e293b',
  color: '#38bdf8',
  border: '1px solid #334155',
  borderRadius: 6,
  fontSize: 12,
  fontWeight: 'bold',
  cursor: 'pointer',
};

const printBtnStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  padding: '6px 14px',
  background: '#0284c7',
  color: '#fff',
  border: 'none',
  borderRadius: 6,
  fontWeight: 'bold',
  fontSize: 12,
  cursor: 'pointer',
};

const closeBtnStyle = {
  background: 'transparent',
  border: 'none',
  color: '#94a3b8',
  cursor: 'pointer',
};

const paperStyle = {
  flex: 1,
  overflowY: 'auto',
  background: '#ffffff',
  color: '#0f172a',
  padding: '28px 36px',
};

const invoiceHeader = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
};

const clientInfoBox = {
  display: 'flex',
  justifyContent: 'space-between',
  background: '#f8fafc',
  padding: '10px 14px',
  borderRadius: 6,
  border: '1px solid #e2e8f0',
  fontSize: 12,
  marginBottom: 16,
};

const sectionTitle = {
  margin: '16px 0 10px',
  fontSize: 14,
  fontWeight: 700,
  color: '#0284c7',
};

const tableStyle = {
  width: '100%',
  borderCollapse: 'collapse',
  fontSize: 12,
};

const thRowStyle = {
  background: '#f1f5f9',
};

const thStyle = {
  padding: '8px 10px',
  border: '1px solid #cbd5e1',
  textAlign: 'center',
  fontWeight: 700,
  color: '#334155',
};

const trStyle = {
  borderBottom: '1px solid #e2e8f0',
};

const tdStyle = {
  padding: '8px 10px',
  border: '1px solid #e2e8f0',
  textAlign: 'center',
  color: '#1e293b',
};

const financialSummaryGrid = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  background: '#f8fafc',
  border: '1px solid #e2e8f0',
  borderRadius: 8,
  padding: 16,
};

const summaryRow = {
  display: 'flex',
  justifyContent: 'space-between',
  fontSize: 13,
  color: '#334155',
};

const finalTotalBanner = {
  marginTop: 10,
  paddingTop: 12,
  borderTop: '2px dashed #cbd5e1',
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
};

const termsBox = {
  marginTop: 20,
  background: '#f8fafc',
  border: '1px solid #cbd5e1',
  borderRadius: 6,
  padding: '12px 16px',
};

const signatureRow = {
  display: 'flex',
  justifyContent: 'space-around',
  marginTop: 36,
  paddingTop: 16,
};

const signBox = {
  width: 220,
  borderTop: '1px dashed #94a3b8',
  textAlign: 'center',
  paddingTop: 8,
  fontSize: 12,
  color: '#475569',
};

const bomGrid = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
  gap: 8,
  marginTop: 8,
};

const bomItem = {
  display: 'flex',
  justifyContent: 'space-between',
  background: '#f8fafc',
  border: '1px solid #e2e8f0',
  borderRadius: 6,
  padding: '8px 10px',
  fontSize: 12,
};

const workshopProfitBox = {
  marginTop: 20,
  padding: 16,
  background: '#f1f5f9',
  border: '1px solid #cbd5e1',
  borderRadius: 8,
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
};

const profitRow = {
  display: 'flex',
  justifyContent: 'space-between',
  fontSize: 13,
  color: '#1e293b',
};

export default InvoiceModal;
