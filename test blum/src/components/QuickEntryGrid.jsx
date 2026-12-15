import React, { useState, useRef, useEffect } from 'react';
import {
  Keyboard,
  Plus,
  Scissors,
  Sparkles,
} from 'lucide-react';
import { NumericInput } from './NumericInput';

function parseEdgeCode(code) {
  const c = String(code || '').trim().toLowerCase();
  switch (c) {
    case '4':
    case 'all':
      return { top: true, bottom: true, left: true, right: true };
    case '2t':
      return { top: true, bottom: true, left: false, right: false };
    case '1t':
      return { top: true, bottom: false, left: false, right: false };
    case '2a':
      return { top: false, bottom: false, left: true, right: true };
    case '1a':
      return { top: false, bottom: false, left: true, right: false };
    case '1t1a':
      return { top: true, bottom: false, left: true, right: false };
    case '2t1a':
      return { top: true, bottom: true, left: true, right: false };
    case '1t2a':
      return { top: true, bottom: false, left: true, right: true };
    default:
      return { top: false, bottom: false, left: false, right: false };
  }
}

const MATERIAL_OPTIONS = [
  { id: 'white_16', name: 'سفید صابونی ۱۶ میل', color: 'var(--t-text)' },
  { id: 'oak_18', name: 'روکش بلوط ۱۸ میل', color: 'var(--t-warning)' },
  { id: 'walnut_18', name: 'روکش گردو ۱۸ میل', color: '#78350f' },
  { id: 'highgloss_16', name: 'هایگلاس سفید ۱۶ میل', color: '#e0f2fe' },
  { id: 'fiber_4', name: 'فیبر پشت ۴ میل', color: 'var(--t-text-soft2)' },
];

const createEmptyRow = (index) => ({
  id: `quick-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  name: `قطعه ${index}`,
  width: '',
  height: '',
  count: 1,
  material: 'white_16',
  pvcCode: '1t',        // پیش‌فرض: یک طول نوار
  miter: 'none',        // فارسی‌بر: none | 1 | 2 | 4
  liner: 'none',        // لاینر نوری: none | recessed (توکار) | surface (روکار)
  steelStrip: 'none',   // نوار استیل: none | silver | gold | black
  allowRotation: true,  // چرخش مجاز
  notes: '',
});

// مجموع ستون‌های قابل پیمایش با Enter (از ۰ تا ۹)
const TOTAL_COLS = 9;

export function QuickEntryGrid({ onSubmitParts, onDirectNesting }) {
  const [rows, setRows] = useState([
    {
      id: 'init-1',
      name: 'دیواره طرفین',
      width: '720',
      height: '560',
      count: 2,
      material: 'white_16',
      pvcCode: '1t2a',
      miter: 'none',
      liner: 'none',
      steelStrip: 'none',
      allowRotation: true,
      notes: 'شیار فیبر پشت ۱۶ میل',
    },
    {
      id: 'init-2',
      name: 'کف یونیت',
      width: '564',
      height: '560',
      count: 1,
      material: 'white_16',
      pvcCode: '1t',
      miter: 'none',
      liner: 'none',
      steelStrip: 'none',
      allowRotation: true,
      notes: '',
    },
    {
      id: 'init-3',
      name: 'درب ممبران CNC',
      width: '716',
      height: '596',
      count: 1,
      material: 'oak_18',
      pvcCode: '0',
      miter: 'none',
      liner: 'recessed',
      steelStrip: 'gold',
      allowRotation: false,
      notes: 'کاسه لولا ۳۵ میل + شیار لاینر',
    },
  ]);

  const inputsRef = useRef({});
  const pendingFocusRef = useRef(null);

  // فوکوس خودکار هنگام انتقال سلول یا اضافه شدن سطر جدید
  useEffect(() => {
    if (pendingFocusRef.current) {
      const { row, col } = pendingFocusRef.current;
      pendingFocusRef.current = null;
      const el = inputsRef.current[`${row}-${col}`];
      if (el) {
        el.focus();
        if (el.select) el.select();
      }
    }
  }, [rows]);

  const setRef = (rowIdx, colIdx) => (el) => {
    inputsRef.current[`${rowIdx}-${colIdx}`] = el;
  };

  const updateRow = (rowIdx, field, value) => {
    setRows((prev) =>
      prev.map((row, idx) => (idx === rowIdx ? { ...row, [field]: value } : row))
    );
  };

  const addRow = (focusCol = 1) => {
    setRows((prev) => {
      const next = [...prev, createEmptyRow(prev.length + 1)];
      pendingFocusRef.current = { row: next.length - 1, col: focusCol };
      return next;
    });
  };

  const deleteRow = (rowIdx) => {
    if (rows.length === 1) {
      setRows([createEmptyRow(1)]);
      return;
    }
    setRows((prev) => prev.filter((_, idx) => idx !== rowIdx));
  };

  // مدیریت کلیدهای Enter و Ctrl + D
  const handleKeyDown = (e, rowIdx, colIdx) => {
    // Ctrl + D: کپی کردن ردیف بالایی در ردیف فعلی
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      if (rowIdx > 0) {
        const prevRow = rows[rowIdx - 1];
        setRows((prev) =>
          prev.map((r, idx) =>
            idx === rowIdx
              ? {
                  ...prevRow,
                  id: `quick-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  name: `${prevRow.name} (کپی)`,
                }
              : r
          )
        );
      }
      return;
    }

    // Enter: حرکت به ستون بعدی یا ساخت ردیف جدید
    if (e.key === 'Enter') {
      e.preventDefault();
      if (colIdx < TOTAL_COLS - 1) {
        const nextEl = inputsRef.current[`${rowIdx}-${colIdx + 1}`];
        if (nextEl) {
          nextEl.focus();
          if (nextEl.select) nextEl.select();
        }
      } else {
        // آخرین ستون سطر: انتقال به سطر بعدی یا ساخت سطر جدید
        if (rowIdx < rows.length - 1) {
          const nextEl = inputsRef.current[`${rowIdx + 1}-1`];
          if (nextEl) {
            nextEl.focus();
            if (nextEl.select) nextEl.select();
          }
        } else {
          addRow(1); // ساخت سطر جدید با فوکوس روی فیلد طول
        }
      }
    }
  };

  // بارگذاری داده‌های نمونه برای آزمایش سریع
  const loadPresetData = () => {
    setRows([
      { id: 'p-1', name: 'دیواره چپ', width: '720', height: '560', count: 1, material: 'white_16', pvcCode: '1t2a', miter: 'none', liner: 'none', steelStrip: 'none', allowRotation: true, notes: 'شیار فیبر ۴ میل' },
      { id: 'p-2', name: 'دیواره راست', width: '720', height: '560', count: 1, material: 'white_16', pvcCode: '1t2a', miter: 'none', liner: 'none', steelStrip: 'none', allowRotation: true, notes: 'سوراخکاری پین طبقه' },
      { id: 'p-3', name: 'کف یونیت', width: '564', height: '560', count: 1, material: 'white_16', pvcCode: '1t', miter: 'none', liner: 'none', steelStrip: 'none', allowRotation: true, notes: '' },
      { id: 'p-4', name: 'قیدهای دوبل سقف', width: '564', height: '100', count: 2, material: 'white_16', pvcCode: '1t', miter: 'none', liner: 'none', steelStrip: 'none', allowRotation: true, notes: '' },
      { id: 'p-5', name: 'طبقه متحرک', width: '562', height: '540', count: 1, material: 'white_16', pvcCode: '1t', miter: 'none', liner: 'none', steelStrip: 'none', allowRotation: true, notes: '' },
      { id: 'p-6', name: 'درب CNC طرح شیار', width: '716', height: '596', count: 1, material: 'oak_18', pvcCode: '0', miter: 'none', liner: 'recessed', steelStrip: 'gold', allowRotation: false, notes: 'کاسه لولا ۳۵ میل چپ' },
      { id: 'p-7', name: 'فیبر پشت ۴ میل', width: '716', height: '596', count: 1, material: 'fiber_4', pvcCode: '0', miter: 'none', liner: 'none', steelStrip: 'none', allowRotation: true, notes: '' },
    ]);
  };

  // بارگذاری دقیق ۶ ردیف جدول تصویر ارسالی (۲۹ قطعه)
  const loadPhotoCutListData = () => {
    setRows([
      { id: 'img-1', name: 'Sample part 1', width: '450', height: '1800', count: 1, material: 'white_16', pvcCode: '0', miter: 'none', liner: 'none', steelStrip: 'none', allowRotation: true, notes: 'ردیف ۱ جدول تصویر' },
      { id: 'img-2', name: 'Sample part 2', width: '534', height: '926', count: 2, material: 'white_16', pvcCode: '0', miter: 'none', liner: 'none', steelStrip: 'none', allowRotation: true, notes: 'ردیف ۲ جدول تصویر' },
      { id: 'img-3', name: 'Sample part 3', width: '576', height: '120', count: 16, material: 'white_16', pvcCode: '0', miter: 'none', liner: 'none', steelStrip: 'none', allowRotation: true, notes: 'ردیف ۳ جدول تصویر' },
      { id: 'img-4', name: 'Sample part 4', width: '518', height: '120', count: 1, material: 'white_16', pvcCode: '0', miter: 'none', liner: 'none', steelStrip: 'none', allowRotation: true, notes: 'ردیف ۴ جدول تصویر' },
      { id: 'img-5', name: 'Sample part 5', width: '456', height: '490', count: 8, material: 'white_16', pvcCode: '0', miter: 'none', liner: 'none', steelStrip: 'none', allowRotation: true, notes: 'ردیف ۵ جدول تصویر' },
      { id: 'img-6', name: 'Sample part 6', width: '456', height: '150', count: 1, material: 'white_16', pvcCode: '0', miter: 'none', liner: 'none', steelStrip: 'none', allowRotation: true, notes: 'ردیف ۶ جدول تصویر' },
    ]);
  };

  // ارسال قطعات معتبر به الگوریتم چیدمان
  const handleSubmit = (target = 'nesting') => {
    const validParts = rows
      .filter((r) => Number(r.width) > 0 && Number(r.height) > 0 && Number(r.count) > 0)
      .map((r) => {
        const mat = MATERIAL_OPTIONS.find((m) => m.id === r.material) || MATERIAL_OPTIONS[0];
        const isDoor = r.name.includes('درب') || r.material === 'oak_18' || r.material === 'walnut_18';

        return {
          id: r.id,
          name: r.name.trim() || 'قطعه',
          width: Math.round(Number(r.width)),
          height: Math.round(Number(r.height)),
          length: Math.round(Number(r.width)), // برای سازگاری با متغیرهای طول و عرض
          count: Math.round(Number(r.count)),
          material: mat.name,
          materialId: r.material,
          allowRotation: r.allowRotation,
          edges: parseEdgeCode(r.pvcCode),
          pvcCode: r.pvcCode,
          miter: r.miter,
          liner: r.liner,
          steelStrip: r.steelStrip,
          isCnc: isDoor || r.liner !== 'none' || r.steelStrip !== 'none',
          notes: r.notes.trim(),
        };
      });

    if (validParts.length === 0) {
      alert('لطفاً حداقل یک قطعه با طول، عرض و تعداد معتبر وارد کنید.');
      return;
    }

    if (target === 'nesting' && onDirectNesting) {
      onDirectNesting(validParts);
    } else if (onSubmitParts) {
      onSubmitParts(validParts);
    }
  };

  const totalPieces = rows.reduce(
    (sum, r) => sum + (Number(r.width) > 0 && Number(r.height) > 0 ? Number(r.count || 0) : 0),
    0
  );

  return (
    <div
      style={{
        background: 'var(--t-bg-row)',
        color: 'var(--t-text)',
        borderRadius: 16,
        border: '1px solid var(--t-border)',
        padding: 20,
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
        fontFamily: 'inherit',
      }}
      dir="rtl"
    >
      {/* هدر و راهنمای میانبرهای کیبورد */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          borderBottom: '1px solid var(--t-border)',
          paddingBottom: 14,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 10,
              background: 'var(--t-accent)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Keyboard size={20} color="#fff" />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>
                ورود سریع لیست برش (حالت تایپیست و بدون نیاز به موس)
              </h3>
              <span
                style={{
                  fontSize: 10,
                  background: 'var(--t-accent)',
                  color: '#fff',
                  padding: '2px 8px',
                  borderRadius: 999,
                  fontWeight: 700,
                }}
              >
                Super Fast
              </span>
            </div>
            <p style={{ margin: '3px 0 0', fontSize: 12, color: 'var(--t-text-mute)' }}>
              <kbd style={kbdStyle}>Enter</kbd> رفتن به خانه بعدی / ساخت سطر جدید |{' '}
              <kbd style={kbdStyle}>Ctrl + D</kbd> کپی فوری سطر بالایی |{' '}
              کدهای نوار: <code style={codeStyle}>4</code> (دورتا‌دور)،{' '}
              <code style={codeStyle}>2t</code> (۲ طول)،{' '}
              <code style={codeStyle}>1t</code> (۱ طول)،{' '}
              <code style={codeStyle}>1t1a</code> (۱طول ۱عرض)،{' '}
              <code style={codeStyle}>0</code> (ندارد)
            </p>
          </div>
        </div>

        {/* دکمه‌های اقدام سریع */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={loadPhotoCutListData}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              background: 'rgba(16,185,129,0.14)',
              color: '#34d399',
              border: '1px solid rgba(16,185,129,0.45)',
              padding: '7px 12px',
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
            title="بارگذاری ۶ ردیف قطعات جدول عکس (۲۹ قطعه)"
          >
            <Sparkles size={14} color="#34d399" />
            <span>نمونه جدول عکس (۲۹ قطعه)</span>
          </button>

          <button
            type="button"
            onClick={loadPresetData}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              background: 'var(--t-border)',
              color: 'var(--t-text-soft2)',
              border: '1px solid var(--t-border-strong)',
              padding: '7px 12px',
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
            }}
            title="نمونه قطعات کابینت استاندارد جهت تست"
          >
            <Sparkles size={14} color="var(--t-accent-light)" />
            <span>بارگذاری نمونه یونیت</span>
          </button>

          <span
            style={{
              background: 'var(--t-border)',
              border: '1px solid var(--t-border-strong)',
              color: 'var(--t-accent-light)',
              padding: '6px 12px',
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            مجموع: {totalPieces} قطعه
          </span>

          {onSubmitParts && (
            <button
              type="button"
              onClick={() => handleSubmit('order')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                background: '#059669',
                color: '#fff',
                border: 'none',
                padding: '8px 14px',
                borderRadius: 8,
                fontSize: 12,
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              <Plus size={15} />
              <span>ثبت در سفارش + نستینگ ({totalPieces})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => handleSubmit('nesting')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              background: 'var(--t-accent)',
              color: '#fff',
              border: 'none',
              padding: '8px 18px',
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 800,
              cursor: 'pointer',
              boxShadow: '0 2px 10px rgba(2, 132, 199, 0.4)',
            }}
          >
            <Scissors size={15} />
            <span>انتقال مستقیم به چیدمان برش ({totalPieces})</span>
          </button>
        </div>
      </div>

      {/* جدول ورود داده‌های سریع با کیبورد */}
      <div style={{ overflowX: 'auto' }}>
        <table
          style={{
            width: '100%',
            minWidth: 1050,
            borderCollapse: 'collapse',
            fontSize: 12,
            border: '1px solid var(--t-border)',
          }}
        >
          <thead>
            <tr style={{ background: 'var(--t-bg-row2)', color: 'var(--t-text-mute)', textAlign: 'right' }}>
              <th style={thStyleCenter}>#</th>
              <th style={{ ...thStyle, width: 150 }}>نام قطعه</th>
              <th style={{ ...thStyleCenter, width: 85 }}>طول (mm)</th>
              <th style={{ ...thStyleCenter, width: 85 }}>عرض (mm)</th>
              <th style={{ ...thStyleCenter, width: 65 }}>تعداد</th>
              <th style={{ ...thStyle, width: 140 }}>جنس ورق (Material)</th>
              <th style={{ ...thStyleCenter, width: 90 }}>کد نوار PVC</th>
              <th style={{ ...thStyle, width: 100 }}>فارسی‌بر ۴۵°</th>
              <th style={{ ...thStyle, width: 100 }}>لاینر نوری</th>
              <th style={{ ...thStyle, width: 100 }}>نوار استیل</th>
              <th style={{ ...thStyle, width: 170 }}>توضیحات (شیار، لولا...)</th>
              <th style={thStyleCenter}>حذف</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIdx) => (
              <tr
                key={row.id}
                style={{
                  background: rowIdx % 2 === 0 ? 'var(--t-bg-row)' : 'var(--t-bg-row2)',
                  borderBottom: '1px solid var(--t-border)',
                }}
              >
                <td style={tdStyleCenter}>{rowIdx + 1}</td>

                {/* ستون ۰: نام قطعه */}
                <td style={tdStyle}>
                  <input
                    ref={setRef(rowIdx, 0)}
                    type="text"
                    value={row.name}
                    onChange={(e) => updateRow(rowIdx, 'name', e.target.value)}
                    onKeyDown={(e) => handleKeyDown(e, rowIdx, 0)}
                    placeholder="دیواره، کف، درب..."
                    style={inputStyle}
                  />
                </td>

                {/* ستون ۱: طول */}
                <td style={tdStyle}>
                  <span
                    style={{ display: 'block' }}
                    ref={(node) => setRef(rowIdx, 1)(node?.querySelector('input') || null)}
                  >
                    <NumericInput
                      min={0}
                      emptyValue=""
                      value={row.width}
                      onChange={(val) => updateRow(rowIdx, 'width', val === '' ? '' : String(val))}
                      onKeyDown={(e) => handleKeyDown(e, rowIdx, 1)}
                      placeholder="720"
                      style={{ ...inputStyle, textAlign: 'center', fontFamily: 'monospace', fontWeight: 700 }}
                    />
                  </span>
                </td>

                {/* ستون ۲: عرض */}
                <td style={tdStyle}>
                  <span
                    style={{ display: 'block' }}
                    ref={(node) => setRef(rowIdx, 2)(node?.querySelector('input') || null)}
                  >
                    <NumericInput
                      min={0}
                      emptyValue=""
                      value={row.height}
                      onChange={(val) => updateRow(rowIdx, 'height', val === '' ? '' : String(val))}
                      onKeyDown={(e) => handleKeyDown(e, rowIdx, 2)}
                      placeholder="560"
                      style={{ ...inputStyle, textAlign: 'center', fontFamily: 'monospace', fontWeight: 700 }}
                    />
                  </span>
                </td>

                {/* ستون ۳: تعداد */}
                <td style={tdStyle}>
                  <span
                    style={{ display: 'block' }}
                    ref={(node) => setRef(rowIdx, 3)(node?.querySelector('input') || null)}
                  >
                    <NumericInput
                      min={1}
                      value={row.count}
                      onChange={(val) => updateRow(rowIdx, 'count', val)}
                      onKeyDown={(e) => handleKeyDown(e, rowIdx, 3)}
                      style={{ ...inputStyle, textAlign: 'center', fontFamily: 'monospace', fontWeight: 700, color: 'var(--t-accent-light)' }}
                    />
                  </span>
                </td>

                {/* ستون ۴: جنس ورق */}
                <td style={tdStyle}>
                  <select
                    ref={setRef(rowIdx, 4)}
                    value={row.material}
                    onChange={(e) => updateRow(rowIdx, 'material', e.target.value)}
                    onKeyDown={(e) => handleKeyDown(e, rowIdx, 4)}
                    style={selectStyle}
                  >
                    {MATERIAL_OPTIONS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </td>

                {/* ستون ۵: کد نوار PVC */}
                <td style={tdStyle}>
                  <input
                    ref={setRef(rowIdx, 5)}
                    type="text"
                    value={row.pvcCode}
                    onChange={(e) => updateRow(rowIdx, 'pvcCode', e.target.value)}
                    onKeyDown={(e) => handleKeyDown(e, rowIdx, 5)}
                    placeholder="1t, 2t, 4, 0"
                    style={{
                      ...inputStyle,
                      textAlign: 'center',
                      fontFamily: 'monospace',
                      fontWeight: 800,
                      color: 'var(--t-warning-light)',
                      textTransform: 'uppercase',
                    }}
                  />
                </td>

                {/* ستون ۶: فارسی‌بر ۴۵° */}
                <td style={tdStyle}>
                  <select
                    ref={setRef(rowIdx, 6)}
                    value={row.miter}
                    onChange={(e) => updateRow(rowIdx, 'miter', e.target.value)}
                    onKeyDown={(e) => handleKeyDown(e, rowIdx, 6)}
                    style={selectStyle}
                  >
                    <option value="none">ندارد</option>
                    <option value="1">۱ لبه</option>
                    <option value="2">۲ لبه</option>
                    <option value="4">دور تا دور</option>
                  </select>
                </td>

                {/* ستون ۷: لاینر نوری */}
                <td style={tdStyle}>
                  <select
                    ref={setRef(rowIdx, 7)}
                    value={row.liner}
                    onChange={(e) => updateRow(rowIdx, 'liner', e.target.value)}
                    onKeyDown={(e) => handleKeyDown(e, rowIdx, 7)}
                    style={selectStyle}
                  >
                    <option value="none">ندارد</option>
                    <option value="recessed">شیار توکار</option>
                    <option value="surface">روکار</option>
                  </select>
                </td>

                {/* ستون ۸: نوار استیل */}
                <td style={tdStyle}>
                  <select
                    ref={setRef(rowIdx, 8)}
                    value={row.steelStrip}
                    onChange={(e) => updateRow(rowIdx, 'steelStrip', e.target.value)}
                    onKeyDown={(e) => handleKeyDown(e, rowIdx, 8)}
                    style={selectStyle}
                  >
                    <option value="none">ندارد</option>
                    <option value="silver">استیل نقره‌ای</option>
                    <option value="gold">استیل طلایی</option>
                    <option value="black">مشکی مات</option>
                  </select>
                </td>

                {/* ستون ۹: توضیحات */}
                <td style={tdStyle}>
                  <input
                    ref={setRef(rowIdx, 9)}
                    type="text"
                    value={row.notes}
                    onChange={(e) => updateRow(rowIdx, 'notes', e.target.value)}
                    onKeyDown={(e) => handleKeyDown(e, rowIdx, 9)}
                    placeholder="شیار فیبر، کاسه لولا..."
                    style={inputStyle}
                  />
                </td>

                {/* حذف سطر */}
                <td style={tdStyleCenter}>
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => deleteRow(rowIdx)}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--t-danger-light)',
                      cursor: 'pointer',
                      fontSize: 16,
                      fontWeight: 'bold',
                      padding: 4,
                    }}
                    title="حذف سطر"
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* فوتر جدول: افزودن سطر دستی و خلاصه */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 10,
        }}
      >
        <button
          type="button"
          onClick={() => addRow(1)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            background: 'var(--t-border)',
            border: '1px dashed var(--t-border-strong)',
            color: 'var(--t-accent-light)',
            padding: '7px 14px',
            borderRadius: 8,
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          <Plus size={15} />
          <span>+ افزودن ردیف جدید (یا زدن Enter در آخرین خانه)</span>
        </button>

        <div style={{ display: 'flex', gap: 12, fontSize: 12, color: 'var(--t-text-mute)' }}>
          <span>تعداد سطرها: <strong>{rows.length}</strong></span>
          <span>قطعات معتبر: <strong style={{ color: 'var(--t-success-light)' }}>{totalPieces} عدد</strong></span>
        </div>
      </div>
    </div>
  );
}

const thStyle = {
  padding: '10px 12px',
  border: '1px solid var(--t-border)',
  fontWeight: 700,
  fontSize: 12,
};

const thStyleCenter = {
  ...thStyle,
  textAlign: 'center',
};

const tdStyle = {
  padding: '4px 6px',
  border: '1px solid var(--t-border)',
};

const tdStyleCenter = {
  ...tdStyle,
  textAlign: 'center',
  color: 'var(--t-text-faint)',
};

const inputStyle = {
  width: '100%',
  padding: '6px 8px',
  background: 'var(--t-bg-row2)',
  border: '1px solid var(--t-border)',
  borderRadius: 6,
  color: 'var(--t-text)',
  fontSize: 12,
  outline: 'none',
  boxSizing: 'border-box',
};

const selectStyle = {
  ...inputStyle,
  cursor: 'pointer',
};

const kbdStyle = {
  background: 'var(--t-border)',
  border: '1px solid var(--t-border-strong)',
  borderRadius: 4,
  padding: '1px 5px',
  fontSize: 11,
  color: 'var(--t-text-soft2)',
  fontFamily: 'monospace',
};

const codeStyle = {
  color: 'var(--t-warning-light)',
  fontWeight: 'bold',
  background: 'rgba(245, 158, 11, 0.1)',
  padding: '1px 4px',
  borderRadius: 4,
};
