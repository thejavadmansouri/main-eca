import React, { useMemo, useState } from 'react';
import {
  X,
  FileSpreadsheet,
  Cpu,
  Layers,
  Download,
  CheckCircle2,
  Table,
  Info,
  Printer,
  Clock,
} from 'lucide-react';
import {
  downloadSingleSheetDXF,
  downloadAllSheetsDXF,
  NESTING_DXF_LAYERS,
} from '../utils/exportNestingDxf';
import {
  downloadNestingFullCSV,
  downloadSheetCSV,
} from '../utils/exportNestingCsv';
import { calculateProjectPricing, getSavedTariffs } from '../utils/pricingEngine';
import {
  buildSmartCutReportData,
  openWorkshopPrintWindow,
  renderSheetPrintSvg,
} from '../utils/nestingPrintReport';
import {
  GCODE_PROFILES,
  downloadSingleSheetGcode,
  downloadAllSheetsGcode,
} from '../utils/exportNestingGcode';
import {
  MACHINE_PROFILES,
  TOOL_LIBRARY,
} from '../utils/toolLibrary';
import {
  generateToolpathPreviewSvg,
  estimateMachiningTime,
} from '../utils/toolpathPreview';
import { NumericInput } from './NumericInput';

export function NestingExportModal({
  isOpen,
  onClose,
  multiResult,
  activeGroup,
  activeSheet,
  orderList = [],
  catalogs = null,
  getWorkflow,
  isPartCut,
  initialTab = 'dxf',
}) {
  const [activeTab, setActiveTab] = useState(initialTab); // 'print' | 'dxf' | 'excel'
  const [downloadSuccess, setDownloadSuccess] = useState('');
  const [jobName, setJobName] = useState('گزارش برش و تولید کارگاه کاردو AI');
  const [includeSheets, setIncludeSheets] = useState(true);
  const [includePipeline, setIncludePipeline] = useState(true);
  const [includeFinancial, setIncludeFinancial] = useState(false);
  const [includeCutSequence, setIncludeCutSequence] = useState(true);
  const [gcodeProfile, setGcodeProfile] = useState('mach3');
  const [feedOverride, setFeedOverride] = useState(null);
  const [rpmOverride, setRpmOverride] = useState(null);
  const [rampType, setRampType] = useState('none');
  const [selectedToolId, setSelectedToolId] = useState('endmill_6');
  const [gcodeZOrigin, setGcodeZOrigin] = useState('top');

  const pricing = useMemo(() => {
    if (!orderList.length && !multiResult?.groups?.length) return null;
    try {
      return calculateProjectPricing(orderList, multiResult, getSavedTariffs());
    } catch {
      return null;
    }
  }, [orderList, multiResult]);

  const reportData = useMemo(
    () =>
      buildSmartCutReportData(multiResult, {
        jobName,
        orderList,
        pricing,
        getWorkflow,
      }),
    [multiResult, jobName, orderList, pricing, getWorkflow]
  );

  if (!isOpen) return null;

  const handleDownload = async (fn, desc) => {
    try {
      await fn();
      setDownloadSuccess(desc);
      setTimeout(() => setDownloadSuccess(''), 3000);
    } catch (err) {
      console.error(err);
      alert('خطا در دانلود فایل: ' + err.message);
    }
  };

  const handleLaunchPrint = () => {
    const ok = openWorkshopPrintWindow(reportData, {
      includeSheets,
      includePipeline,
      includeFinancial,
      includeCutSequence,
    });
    if (ok) {
      setDownloadSuccess('پنجره چاپ / ذخیره PDF با موفقیت باز شد');
      setTimeout(() => setDownloadSuccess(''), 3000);
    }
  };

  const currentMatLabel = activeGroup?.label || activeGroup?.materialId || 'MDF';
  const totalProjectSheets = multiResult?.grandTotalSheets || 0;

  return (
    <div
      style={{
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
      }}
      dir="rtl"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="مرکز چاپ و خروجی کارگاهی"
        style={{
          width: '100%',
          maxWidth: activeTab === 'print' ? 980 : 720,
          background: 'var(--t-bg-panel)',
          color: 'var(--t-text)',
          borderRadius: 20,
          border: '1px solid var(--t-border-strong)',
          boxShadow: '0 25px 60px -15px rgba(0, 0, 0, 0.85)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          maxHeight: '92vh',
          transition: 'max-width 0.2s ease',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* هدر مدال */}
        <div
          style={{
            padding: '14px 20px',
            background: 'var(--t-border)',
            borderBottom: '1px solid var(--t-border-strong)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: 'linear-gradient(135deg, var(--t-accent), #2563eb)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Download size={20} color="#fff" />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: 'var(--t-text)' }}>
                مرکز چاپ PDF کارگاهی، خروجی DXF و اکسل
              </h3>
              <span style={{ fontSize: 12, color: 'var(--t-text-mute)' }}>
                گزارش کاغذی سبک SmartCUT (ورق + R1..Rk + مراحل تولید)، فایل‌های CNC و اکسل
              </span>
            </div>
          </div>

          <button
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--t-text-mute)',
              cursor: 'pointer',
              padding: 6,
              borderRadius: 8,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* پیام موفقیت */}
        {downloadSuccess && (
          <div
            style={{
              padding: '9px 20px',
              background: 'rgba(34, 197, 94, 0.15)',
              borderBottom: '1px solid rgba(34, 197, 94, 0.3)',
              color: 'var(--t-success)',
              fontSize: 12,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <CheckCircle2 size={16} />
            <span>{downloadSuccess}</span>
          </div>
        )}

        {/* سوییچ ۳ تب: گزارش چاپ A4/PDF | DXF | اکسل */}
        <div
          style={{
            display: 'flex',
            background: 'var(--t-bg-deep)',
            padding: '10px 20px',
            gap: 10,
            borderBottom: '1px solid var(--t-border)',
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            onClick={() => setActiveTab('print')}
            style={{
              flex: 1,
              minWidth: 180,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 7,
              padding: '9px 14px',
              borderRadius: 11,
              border: '1px solid',
              borderColor: activeTab === 'print' ? 'var(--t-accent)' : 'var(--t-border-strong)',
              background: activeTab === 'print' ? 'var(--t-accent)' : 'var(--t-border)',
              color: activeTab === 'print' ? '#fff' : 'var(--t-text-mute)',
              fontWeight: 700,
              fontSize: 12.5,
              cursor: 'pointer',
            }}
          >
            <Printer size={15} />
            <span>گزارش چاپ / PDF (سبک SmartCUT)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('dxf')}
            style={{
              flex: 1,
              minWidth: 160,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 7,
              padding: '9px 14px',
              borderRadius: 11,
              border: '1px solid',
              borderColor: activeTab === 'dxf' ? 'var(--t-accent-light)' : 'var(--t-border-strong)',
              background: activeTab === 'dxf' ? 'var(--t-accent)' : 'var(--t-border)',
              color: activeTab === 'dxf' ? '#fff' : 'var(--t-text-mute)',
              fontWeight: 700,
              fontSize: 12.5,
              cursor: 'pointer',
            }}
          >
            <Cpu size={15} />
            <span>خروجی CNC (G-Code و DXF)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('excel')}
            style={{
              flex: 1,
              minWidth: 160,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 7,
              padding: '9px 14px',
              borderRadius: 11,
              border: '1px solid',
              borderColor: activeTab === 'excel' ? 'var(--t-success-light)' : 'var(--t-border-strong)',
              background: activeTab === 'excel' ? 'var(--t-success)' : 'var(--t-border)',
              color: activeTab === 'excel' ? '#fff' : 'var(--t-text-mute)',
              fontWeight: 700,
              fontSize: 12.5,
              cursor: 'pointer',
            }}
          >
            <FileSpreadsheet size={15} />
            <span>خروجی اکسل (BOM و مراحل)</span>
          </button>
        </div>

        {/* محتوای تب فعال */}
        <div style={{ flex: 1, overflowY: 'auto', padding: 18 }}>
          {activeTab === 'print' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* نوار تنظیمات چاپ */}
              <div
                style={{
                  background: 'var(--t-bg-deep)',
                  border: '1px solid var(--t-border-strong)',
                  borderRadius: 12,
                  padding: '12px 14px',
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 12,
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', flex: 1 }}>
                  <input
                    type="text"
                    value={jobName}
                    onChange={(e) => setJobName(e.target.value)}
                    placeholder="عنوان سفارش در بالای برگه..."
                    style={{
                      padding: '6px 10px',
                      borderRadius: 7,
                      border: '1px solid var(--t-border-strong)',
                      background: 'var(--t-bg-panel)',
                      color: 'var(--t-text)',
                      fontSize: 12,
                      minWidth: 220,
                    }}
                  />
                  <label style={chkLbl}>
                    <input type="checkbox" checked={includeSheets} onChange={(e) => setIncludeSheets(e.target.checked)} />
                    <span>نقشه ورق‌ها + جدول R1..Rk</span>
                  </label>
                  <label style={chkLbl}>
                    <input type="checkbox" checked={includePipeline} onChange={(e) => setIncludePipeline(e.target.checked)} />
                    <span>چک‌لیست مراحل تولید</span>
                  </label>
                  <label style={chkLbl}>
                    <input type="checkbox" checked={includeFinancial} onChange={(e) => setIncludeFinancial(e.target.checked)} />
                    <span>خلاصه مالی فاکتور</span>
                  </label>
                  <label style={chkLbl}>
                    <input type="checkbox" checked={includeCutSequence} onChange={(e) => setIncludeCutSequence(e.target.checked)} />
                    <span>توالی برش دورکن (C1..Ck)</span>
                  </label>
                </div>

                <button
                  type="button"
                  onClick={handleLaunchPrint}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '9px 18px',
                    borderRadius: 9,
                    border: 'none',
                    background: 'var(--t-accent)',
                    color: '#fff',
                    fontSize: 13,
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  <Printer size={16} />
                  <span>چاپ A4 / ذخیره PDF ({reportData.pages.length + (includePipeline || includeFinancial ? 1 : 0)} صفحه)</span>
                </button>
              </div>

              {/* پیش‌نمایش زنده برگه‌های کاغذی سفید A4 */}
              {reportData.pages.length === 0 ? (
                <div style={{ textAlign: 'center', padding: 40, color: 'var(--t-text-mute)', fontSize: 13 }}>
                  قطعه‌ای برای تولید گزارش چاپی وجود ندارد.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {includeSheets &&
                    reportData.pages.map((pg) => (
                      <div key={`${pg.groupMaterialId}_${pg.pageNumber}`} style={a4PaperCard}>
                        <div style={a4Header}>
                          <div>
                            <strong>{reportData.jobName}</strong>
                            <span style={{ color: '#64748b', fontSize: 10.5, marginRight: 8 }}>
                              {reportData.createdAt}
                            </span>
                          </div>
                          <span dir="ltr" style={{ fontFamily: 'monospace', fontSize: 11 }}>
                            Page {pg.pageNumber} / {pg.totalPages}
                          </span>
                        </div>

                        <div style={{ margin: '6px 0 8px' }}>
                          <div style={{ fontSize: 13, fontWeight: 800, color: '#0f172a' }}>
                            {pg.pageNumber}). <span dir="ltr">{pg.sheet.width} mm × {pg.sheet.height} mm</span> — {pg.materialLabel}
                            {pg.isOffcut && (
                              <span style={warnTag}>مصرف از تیکه انبار</span>
                            )}
                          </div>
                          <div style={{ fontSize: 10.5, color: '#334155', marginTop: 2 }}>
                            ورق در گروه: <strong>{pg.panelIndexInGroup}/{pg.panelsRequiredInGroup}</strong> •
                            تیغ: <strong>{pg.kerf} mm</strong> •
                            راندمان مصرف: <strong>{pg.usagePct}%</strong> •
                            تیکه مفید (Offcut): <strong>{pg.offcutPct}%</strong> •
                            پرت (Scrap): <strong>{pg.scrapPct}%</strong>
                          </div>
                        </div>

                        <div
                          dangerouslySetInnerHTML={{ __html: renderSheetPrintSvg(pg.sheet, { showCutSequence: includeCutSequence }) }}
                          style={{ marginBottom: 10 }}
                        />

                        <table style={a4Table}>
                          <thead>
                            <tr>
                              <th style={a4Th}>No</th>
                              <th style={a4Th}>شرح قطعه</th>
                              <th style={a4Th}>تعداد</th>
                              <th style={a4Th}>طول × عرض (mm)</th>
                              <th style={a4Th}>مساحت (m²)</th>
                              <th style={a4Th}>مراحل تولید</th>
                            </tr>
                          </thead>
                          <tbody>
                            {pg.partRows.map((r) => (
                              <tr key={r.no}>
                                <td style={a4Td}>{r.no}</td>
                                <td style={{ ...a4Td, textAlign: 'right' }}>
                                  <strong>{r.name}</strong> <span style={{ color: '#64748b' }}>(#{r.indices.join(',')})</span>
                                </td>
                                <td style={a4Td}>{r.qty}</td>
                                <td style={{ ...a4Td, fontFamily: 'monospace' }} dir="ltr">{r.lengthMm} × {r.widthMm}</td>
                                <td style={{ ...a4Td, fontFamily: 'monospace' }} dir="ltr">{r.surfaceM2}</td>
                                <td style={{ ...a4Td, textAlign: 'right', fontSize: 10 }}>{r.pipeline}</td>
                              </tr>
                            ))}
                            {pg.offcutRows.map((r) => (
                              <tr key={r.code} style={{ background: '#fefce8' }}>
                                <td style={a4Td}><strong>{r.code}</strong></td>
                                <td style={{ ...a4Td, textAlign: 'right' }}>تیکه مفید قابل‌ذخیره در انبار ({r.code})</td>
                                <td style={a4Td}>1</td>
                                <td style={{ ...a4Td, fontFamily: 'monospace' }} dir="ltr">{r.lengthMm} × {r.widthMm}</td>
                                <td style={{ ...a4Td, fontFamily: 'monospace' }} dir="ltr">{r.surfaceM2}</td>
                                <td style={a4Td}>بازگشت به انبار Offcuts</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>

                        {includeCutSequence && pg.cutSequence?.length > 0 && (
                          <div style={{ marginTop: 6, padding: '5px 8px', border: '1px solid #fecaca', borderRadius: 5, background: '#fef2f2', fontSize: 10, color: '#7f1d1d', lineHeight: 1.6 }}>
                            <strong>ترتیب برش‌های دورکن / پانل‌بر:</strong>{' '}
                            {pg.cutSequence.map((c) => `(${c.step}) ${c.desc}`).join(' • ')}
                          </div>
                        )}
                      </div>
                    ))}

                  {(includePipeline || includeFinancial) && (
                    <div style={a4PaperCard}>
                      <div style={a4Header}>
                        <strong>چک‌لیست مراحل تولید و آمار تجمیعی پروژه</strong>
                        <span dir="ltr" style={{ fontFamily: 'monospace', fontSize: 11 }}>
                          Page {reportData.pages.length + 1} / {reportData.pages.length + 1}
                        </span>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, margin: '10px 0' }}>
                        <div style={a4Kpi}><span>ورق نو</span><strong>{reportData.grandTotalNewSheets} ورق</strong></div>
                        <div style={a4Kpi}><span>مصرف از انبار تیکه‌ها</span><strong>{reportData.grandTotalOffcutsUsed} تیکه</strong></div>
                        <div style={a4Kpi}><span>تیکه جدید R1..Rk</span><strong>{reportData.grandTotalNewOffcutsGenerated} تیکه</strong></div>
                        <div style={a4Kpi}><span>مجموع قطعات</span><strong>{reportData.grandTotalParts} قطعه</strong></div>
                      </div>

                      {includePipeline && (
                        <table style={a4Table}>
                          <thead>
                            <tr>
                              <th style={a4Th}>گام</th>
                              <th style={a4Th}>ایستگاه تولید</th>
                              <th style={a4Th}>عملیات</th>
                              <th style={a4Th}>شرح کار</th>
                            </tr>
                          </thead>
                          <tbody>
                            {reportData.stationChecklist.map((st, idx) => (
                              <tr key={st.id}>
                                <td style={a4Td}>{idx + 1}</td>
                                <td style={{ ...a4Td, textAlign: 'right' }}><strong>{st.label}</strong></td>
                                <td style={a4Td}>{st.partsCount} قطعه</td>
                                <td style={{ ...a4Td, textAlign: 'right', fontSize: 10 }}>
                                  {st.notesList.join(' • ') || 'برش و آماده‌سازی مطابق لیبل ۵×۵'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}

                      {includeFinancial && pricing && (
                        <div style={{ marginTop: 12, padding: 10, border: '1px solid #cbd5e1', borderRadius: 6, background: '#f8fafc', fontSize: 11.5 }}>
                          <strong>جمع کل برآورد مالی سفارش:</strong>{' '}
                          <span style={{ color: '#0284c7', fontWeight: 800 }}>
                            {Number(pricing.customerInvoice?.finalPayableTotal || 0).toLocaleString('fa-IR')} تومان
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : activeTab === 'dxf' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div
                style={{
                  background: 'var(--t-bg-deep)',
                  borderRadius: 12,
                  padding: 14,
                  border: '1px solid var(--t-accent)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <h4 style={{ margin: 0, fontSize: 13.5, color: 'var(--t-text)', fontWeight: 800 }}>
                      خروجی مستقیم G-Code دستگاه CNC (آماده اجرا بدون CAM)
                    </h4>
                    <span style={{ fontSize: 11, color: 'var(--t-text-mute)' }}>
                      شامل سوراخ گازور ۳۵mm، شیار فیبر ۴mm و برش محیطی چندپله + تَب نگه‌دارنده
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <select
                      value={gcodeProfile}
                      onChange={(e) => setGcodeProfile(e.target.value)}
                      style={{
                        padding: '5px 8px',
                        borderRadius: 6,
                        border: '1px solid var(--t-border-strong)',
                        background: 'var(--t-bg-panel)',
                        color: 'var(--t-text)',
                        fontSize: 11.5,
                      }}
                    >
                      {Object.values(GCODE_PROFILES).map((p) => (
                        <option key={p.id} value={p.id}>{p.label}</option>
                      ))}
                    </select>
                    <select
                      value={gcodeZOrigin}
                      onChange={(e) => setGcodeZOrigin(e.target.value)}
                      style={{
                        padding: '5px 8px',
                        borderRadius: 6,
                        border: '1px solid var(--t-border-strong)',
                        background: 'var(--t-bg-panel)',
                        color: 'var(--t-text)',
                        fontSize: 11.5,
                      }}
                    >
                      <option value="top">مبدأ Z روی ورق (Z- به پایین)</option>
                      <option value="bed">مبدأ Z روی میز وکیوم (Bed Z0)</option>
                    </select>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() =>
                      handleDownload(
                        () => downloadAllSheetsGcode(multiResult.groups, 'Kardo_AI', { profileId: gcodeProfile, zOrigin: gcodeZOrigin, feedCutOverride: feedOverride, spindleRpmOverride: rpmOverride, rampType }),
                        `G-Code کل پروژه (${GCODE_PROFILES[gcodeProfile]?.ext || 'nc'})`
                      )
                    }
                    style={{ ...downloadBtnStyle, flex: 1, background: '#7c3aed' }}
                  >
                    <Cpu size={14} />
                    <span>دانلود G-Code کل ورق‌ها (.{GCODE_PROFILES[gcodeProfile]?.ext || 'nc'})</span>
                  </button>
                  {activeSheet && (
                    <button
                      type="button"
                      onClick={() =>
                        handleDownload(
                          () => downloadSingleSheetGcode(activeSheet, currentMatLabel, 'Kardo_AI', { profileId: gcodeProfile, zOrigin: gcodeZOrigin, feedCutOverride: feedOverride, spindleRpmOverride: rpmOverride, rampType }),
                          `G-Code ورق ${activeSheet.sheetNumber}`
                        )
                      }
                      style={{ ...downloadBtnStyle, flex: 1, background: '#0369a1' }}
                    >
                      <Download size={14} />
                      <span>دانلود G-Code ورق {activeSheet.sheetNumber}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* پیش‌نمایش مسیر ابزار CNC (Toolpath Preview) */}
              {activeSheet && multiResult && (
                <div style={{
                  background: 'var(--t-bg-row2)', borderRadius: 12, padding: 14,
                  border: '1px solid var(--t-border)',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                    <Cpu size={16} color="#7c3aed" />
                    <h4 style={{ margin: 0, fontSize: 13.5, color: 'var(--t-text)', fontWeight: 800 }}>
                      پیش‌نمایش مسیر ابزار CNC
                    </h4>
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10.5, color: 'var(--t-text-mute)' }}>
                      ابزار:
                      <select
                        value={selectedToolId}
                        onChange={(e) => setSelectedToolId(e.target.value)}
                        style={{ padding: '3px 6px', borderRadius: 5, border: '1px solid var(--t-border-strong)', background: 'var(--t-bg-panel)', color: 'var(--t-text)', fontSize: 10.5 }}
                      >
                        {TOOL_LIBRARY.map((t) => (
                          <option key={t.id} value={t.id}>{t.label}</option>
                        ))}
                      </select>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10.5, color: 'var(--t-text-mute)' }}>
                      ورود ابزار:
                      <select
                        value={rampType}
                        onChange={(e) => setRampType(e.target.value)}
                        style={{ padding: '3px 6px', borderRadius: 5, border: '1px solid var(--t-border-strong)', background: 'var(--t-bg-panel)', color: 'var(--t-text)', fontSize: 10.5 }}
                      >
                        <option value="none">مستقیم (Plunge)</option>
                        <option value="helical">مارپیچی (Helical)</option>
                        <option value="zigzag">زیگزاگ (Zigzag)</option>
                        <option value="auto">خودکار (بر اساس متریال)</option>
                      </select>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10.5, color: 'var(--t-text-mute)' }}>
                      سرعت برش (mm/min):
                      <NumericInput
                        min={100}
                        emptyValue={null}
                        value={feedOverride ?? (MACHINE_PROFILES[gcodeProfile]?.feedCut || 4500)}
                        onChange={(val) => setFeedOverride(Number(val) || null)}
                        style={{ width: 65, padding: '3px 5px', borderRadius: 5, border: '1px solid var(--t-border-strong)', background: 'var(--t-bg-panel)', color: 'var(--t-text)', fontSize: 10.5, fontFamily: 'monospace' }}
                      />
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10.5, color: 'var(--t-text-mute)' }}>
                      اسپیندل (RPM):
                      <NumericInput
                        min={1000}
                        emptyValue={null}
                        value={rpmOverride ?? (MACHINE_PROFILES[gcodeProfile]?.spindleRpm || 18000)}
                        onChange={(val) => setRpmOverride(Number(val) || null)}
                        style={{ width: 70, padding: '3px 5px', borderRadius: 5, border: '1px solid var(--t-border-strong)', background: 'var(--t-bg-panel)', color: 'var(--t-text)', fontSize: 10.5, fontFamily: 'monospace' }}
                      />
                    </label>
                  </div>

                  {/* SVG مسیر ابزار */}
                  <div style={{
                    borderRadius: 8, overflow: 'hidden', border: '1px solid var(--t-border)',
                    background: 'var(--t-bg-canvas, #101a2e)',
                  }}>
                    {(() => {
                      const tool = TOOL_LIBRARY.find((t) => t.id === selectedToolId) || TOOL_LIBRARY[0];
                      const preview = generateToolpathPreviewSvg(activeSheet, tool, { bitDiameter: 6, tabs: 2, tabLengthMm: 8 });
                      if (!preview) return null;
                      return <div style={{ width: '100%' }} dangerouslySetInnerHTML={{ __html: preview.svg }} />;
                    })()}
                  </div>

                  {/* راهنما + برآورد زمان */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 6, flexWrap: 'wrap', fontSize: 10 }}>
                    {[
                      { color: '#3b82f6', label: 'کانتور برش' },
                      { color: '#22c55e', label: 'سوراخ' },
                      { color: '#f97316', label: 'شیار' },
                      { color: '#64748b', label: 'حرکت سریع' },
                    ].map((item) => (
                      <span key={item.label} style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--t-text-mute)' }}>
                        <span style={{ width: 10, height: 3, borderRadius: 2, background: item.color, display: 'inline-block' }} />
                        {item.label}
                      </span>
                    ))}
                    {activeSheet && (() => {
                      const est = estimateMachiningTime(activeSheet, { feedCut: feedOverride ?? (MACHINE_PROFILES[gcodeProfile]?.feedCut || 4500) }, { bitDiameter: 6, passes: 3 });
                      return (
                        <span style={{ marginLeft: 'auto', fontFamily: 'monospace', color: 'var(--t-accent-light)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <Clock size={11} />
                          <span>~{Math.round(est.minutes)} دقیقه</span>
                        </span>
                      );
                    })()}
                  </div>
                </div>
              )}

              <div
                style={{
                  background: 'var(--t-bg-row2)',
                  borderRadius: 12,
                  padding: 14,
                  border: '1px solid var(--t-border)',
                  fontSize: 12,
                  color: 'var(--t-text-soft2)',
                  lineHeight: 1.6,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--t-accent-light)', fontWeight: 700, marginBottom: 4 }}>
                  <Info size={15} />
                  <span>استاندارد لایه‌بندی صنعتی AutoCAD R12 DXF:</span>
                </div>
                سازگار با تمام دستگاه‌های CNC چوب و نرم‌افزارهای ArtCAM, Vectric Aspire, AlphaCAM و پانل‌برهای صنعتی.
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>
                <div style={cardStyle}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                    <Layers size={18} color="var(--t-accent-light)" />
                    <h4 style={{ margin: 0, fontSize: 14, color: 'var(--t-text)' }}>
                      DXF تجمیعی تمام ورق‌های پروژه
                    </h4>
                  </div>
                  <p style={{ margin: '0 0 12px', fontSize: 11, color: 'var(--t-text-mute)' }}>
                    شامل {totalProjectSheets} ورق نو از تمام متریال‌ها با مختصات دقیق و برچسب‌های متنی.
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      handleDownload(
                        () => downloadAllSheetsDXF(multiResult.groups, 'Kardo_AI'),
                        'DXF تجمیعی تمام شیت‌های پروژه'
                      )
                    }
                    style={{ ...downloadBtnStyle, background: 'var(--t-accent)' }}
                  >
                    <Download size={14} />
                    <span>دانلود فایل DXF کل پروژه ({totalProjectSheets} ورق)</span>
                  </button>
                </div>

                {activeSheet && (
                  <div style={cardStyle}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                      <Cpu size={18} color="var(--t-success-light)" />
                      <h4 style={{ margin: 0, fontSize: 14, color: 'var(--t-text)' }}>
                        DXF ورق فعال (ورق {activeSheet.sheetNumber})
                      </h4>
                    </div>
                    <p style={{ margin: '0 0 12px', fontSize: 11, color: 'var(--t-text-mute)' }}>
                      مخصوص برش تک‌ورق ({currentMatLabel} - {activeSheet.width} × {activeSheet.height} mm) با {activeSheet.parts.length} قطعه.
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        handleDownload(
                          () => downloadSingleSheetDXF(activeSheet, currentMatLabel, 'Kardo_AI'),
                          `DXF ورق ${activeSheet.sheetNumber}`
                        )
                      }
                      style={{ ...downloadBtnStyle, background: '#0d9488' }}
                    >
                      <Download size={14} />
                      <span>دانلود DXF ورق {activeSheet.sheetNumber}</span>
                    </button>
                  </div>
                )}
              </div>

              <div style={{ marginTop: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--t-text-mute)', marginBottom: 8, display: 'block' }}>
                  لایه‌های تعبیه‌شده در فایل DXF:
                </span>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8, fontSize: 11 }}>
                  {NESTING_DXF_LAYERS.map((layer) => (
                    <div
                      key={layer.name}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        background: 'var(--t-bg-row2)',
                        padding: '6px 10px',
                        borderRadius: 6,
                        border: '1px solid var(--t-border)',
                      }}
                    >
                      <span
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: 2,
                          background: 'var(--t-accent)',
                        }}
                      />
                      <strong style={{ color: 'var(--t-text)', fontFamily: 'monospace' }}>{layer.name}</strong>
                      <span style={{ color: 'var(--t-text-mute)', marginRight: 'auto' }}>{layer.desc}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div
                style={{
                  background: 'var(--t-bg-row2)',
                  borderRadius: 12,
                  padding: 14,
                  border: '1px solid var(--t-border)',
                  fontSize: 12,
                  color: 'var(--t-text-soft2)',
                  lineHeight: 1.6,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--t-success-light)', fontWeight: 700, marginBottom: 4 }}>
                  <CheckCircle2 size={15} />
                  <span>پشتیبانی کامل از زبان فارسی در مایکروسافت اکسل:</span>
                </div>
                فایل‌های CSV با کدگذاری استاندارد UTF-8 BOM ذخیره می‌شوند تا بدون هیچ‌گونه بهم‌ریختگی حروف فارسی باز شوند.
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>
                <div style={cardStyle}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                    <Table size={18} color="var(--t-success-light)" />
                    <h4 style={{ margin: 0, fontSize: 14, color: 'var(--t-text)' }}>
                      اکسل جامع کل پروژه (BOM + مراحل تولید)
                    </h4>
                  </div>
                  <p style={{ margin: '0 0 12px', fontSize: 11, color: 'var(--t-text-mute)' }}>
                    شامل خلاصه متریال‌ها، کات‌لیست تمام قطعات، مختصات شیت و پایپ‌لاین تولید هر قطعه.
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      handleDownload(
                        () =>
                          downloadNestingFullCSV(multiResult, 'Kardo_AI', {
                            getWorkflow,
                            isPartCut,
                          }),
                        'فایل اکسل جامع پروژه و مراحل تولید'
                      )
                    }
                    style={{ ...downloadBtnStyle, background: 'var(--t-success)' }}
                  >
                    <Download size={14} />
                    <span>دانلود اکسل جامع کل پروژه (CSV)</span>
                  </button>
                </div>

                {activeSheet && (
                  <div style={cardStyle}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                      <FileSpreadsheet size={18} color="var(--t-accent-light)" />
                      <h4 style={{ margin: 0, fontSize: 14, color: 'var(--t-text)' }}>
                        اکسل قطعات ورق فعال (ورق {activeSheet.sheetNumber})
                      </h4>
                    </div>
                    <p style={{ margin: '0 0 12px', fontSize: 11, color: 'var(--t-text-mute)' }}>
                      لیست برش اختصاصی اپراتور برای ورق {activeSheet.sheetNumber} شامل {activeSheet.parts.length} قطعه.
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        handleDownload(
                          () =>
                            downloadSheetCSV(activeSheet, currentMatLabel, 'Kardo_AI', {
                              getWorkflow,
                              isPartCut,
                            }),
                          `اکسل قطعات ورق ${activeSheet.sheetNumber}`
                        )
                      }
                      style={{ ...downloadBtnStyle, background: 'var(--t-accent)' }}
                    >
                      <Download size={14} />
                      <span>دانلود اکسل ورق {activeSheet.sheetNumber}</span>
                    </button>
                  </div>
                )}

                <div style={{ ...cardStyle, gridColumn: '1 / -1' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                    <FileSpreadsheet size={18} color="#f59e0b" />
                    <h4 style={{ margin: 0, fontSize: 14, color: 'var(--t-text)' }}>
                      کتاب کار کامل پروژه با فرمت اکسل واقعی (.xlsx چندشیتی)
                    </h4>
                  </div>
                  <p style={{ margin: '0 0 12px', fontSize: 11, color: 'var(--t-text-mute)' }}>
                    فایل استاندارد Microsoft Excel شامل ۷ شیت مجزا: لیست برش، نقشه ورق‌ها، پارامترهای CNC، یراق‌آلات، آنالیز قیمت، ماتریس تولید و برگه کار ایستگاه‌ها.
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      handleDownload(async () => {
                        const { downloadProjectWorkbook } = await import('../io/excelExport');
                        const flatNesting = activeGroup
                          ? {
                              sheets:
                                multiResult?.groups?.flatMap((g) =>
                                  (g.sheets || []).map((sh) => ({ ...sh, materialLabel: g.label }))
                                ) || [],
                            }
                          : null;
                        downloadProjectWorkbook(orderList, flatNesting, catalogs);
                      }, 'کتاب کار اکسل چندشیتی (.xlsx)')
                    }
                    style={{ ...downloadBtnStyle, background: '#b45309' }}
                  >
                    <Download size={14} />
                    <span>دانلود فایل اکسل چندشیتی (.xlsx)</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* فوتر مدال */}
        <div
          style={{
            padding: '12px 20px',
            background: 'var(--t-border)',
            borderTop: '1px solid var(--t-border-strong)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 12,
            color: 'var(--t-text-mute)',
          }}
        >
          <span>کاردو AI (Kardo AI) | سیستم مهندسی تولید مصنوعات چوبی و کابینت</span>
          <button
            onClick={onClose}
            style={{
              padding: '6px 16px',
              background: 'var(--t-border-strong)',
              color: 'var(--t-text)',
              border: 'none',
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            بستن
          </button>
        </div>
      </div>
    </div>
  );
}

const cardStyle = {
  background: 'var(--t-border)',
  border: '1px solid var(--t-border-strong)',
  borderRadius: 14,
  padding: 16,
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'space-between',
};

const downloadBtnStyle = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 8,
  padding: '10px 14px',
  color: '#fff',
  border: 'none',
  borderRadius: 10,
  fontSize: 12,
  fontWeight: 700,
  cursor: 'pointer',
};

const chkLbl = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  fontSize: 11.5,
  color: 'var(--t-text-soft)',
  cursor: 'pointer',
};

const a4PaperCard = {
  background: '#ffffff',
  color: '#0f172a',
  borderRadius: 10,
  padding: '14px 16px',
  border: '1px solid #cbd5e1',
  boxShadow: '0 4px 14px rgba(0,0,0,0.2)',
};

const a4Header = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  borderBottom: '2px solid #0f172a',
  paddingBottom: 5,
  fontSize: 11.5,
};

const warnTag = {
  marginRight: 8,
  fontSize: 10,
  fontWeight: 700,
  padding: '1px 7px',
  borderRadius: 4,
  background: '#fef3c7',
  border: '1px solid #d97706',
  color: '#92400e',
};

const a4Table = {
  width: '100%',
  borderCollapse: 'collapse',
  fontSize: 10.5,
};

const a4Th = {
  border: '1px solid #475569',
  background: '#f1f5f9',
  padding: '4px 6px',
  fontWeight: 700,
  color: '#0f172a',
  textAlign: 'center',
};

const a4Td = {
  border: '1px solid #cbd5e1',
  padding: '4px 6px',
  textAlign: 'center',
  color: '#1e293b',
};

const a4Kpi = {
  border: '1px solid #334155',
  borderRadius: 6,
  padding: '6px 8px',
  textAlign: 'center',
  background: '#f8fafc',
  display: 'flex',
  flexDirection: 'column',
  gap: 2,
  fontSize: 11,
};

export default NestingExportModal;
