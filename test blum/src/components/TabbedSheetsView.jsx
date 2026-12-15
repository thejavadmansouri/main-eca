import React, { useState, useEffect, useMemo } from 'react';
import { Cpu, FileSpreadsheet, Scissors, Printer } from 'lucide-react';
import { extractGuillotineCutSequence } from '../utils/cutSequence';

export function TabbedSheetsView({
  sheets = [],
  cutParts = {},
  cutPartsStatus = {},
  materialId = 'white_16',
  onPartClick,
  onSaveOffcut,
  onPrintSheetLabels,
  onPrintOffcutLabels,
  onExportSheetDxf,
  onExportSheetExcel,
  activeSheetIndex,
  onActiveSheetChange,
}) {
  const [internalActiveIndex, setInternalActiveIndex] = useState(0);
  const activeIndex = activeSheetIndex !== undefined ? activeSheetIndex : internalActiveIndex;
  const setActiveIndex = (idx) => {
    if (onActiveSheetChange) onActiveSheetChange(idx);
    setInternalActiveIndex(idx);
  };
  const [hoveredPartId, setHoveredPartId] = useState(null);
  const [hoveredCutStep, setHoveredCutStep] = useState(null);
  const [focusCutStep, setFocusCutStep] = useState(null);
  const [showCutSequence, setShowCutSequence] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [savedOffcuts, setSavedOffcuts] = useState({});

  const safeSheet = sheets && sheets.length > 0 ? (sheets[activeIndex] || sheets[0]) : null;
  const cutSequence = useMemo(() => (safeSheet ? extractGuillotineCutSequence(safeSheet) : []), [safeSheet]);
  const usableOffcutsForSheet = useMemo(
    () =>
      (safeSheet?.offcuts || [])
        .filter((o) => Math.min(o.width, o.height) >= 200 && Math.max(o.width, o.height) >= 400)
        .map((o, i) => ({
          ...o,
          code: o.code || `R${i + 1}`,
          materialId,
          sourceLabel: safeSheet?.isOffcut ? `تیکه ${safeSheet.sheetNumber}` : `ورق ${safeSheet?.sheetNumber || 1}`,
        })),
    [safeSheet, materialId]
  );

  // جابه‌جایی سریع بین ورق‌ها با کلیدهای چپ و راست کیبورد
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') {
        return;
      }
      if (e.key === 'ArrowLeft') {
        const nextIdx = Math.min(sheets.length - 1, activeIndex + 1);
        if (onActiveSheetChange) onActiveSheetChange(nextIdx);
        setInternalActiveIndex(nextIdx);
      } else if (e.key === 'ArrowRight') {
        const prevIdx = Math.max(0, activeIndex - 1);
        if (onActiveSheetChange) onActiveSheetChange(prevIdx);
        setInternalActiveIndex(prevIdx);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [sheets.length, activeIndex, onActiveSheetChange]);

  if (!sheets || sheets.length === 0) {
    return (
      <div
        style={{
          padding: 32,
          textAlign: 'center',
          color: 'var(--t-text-mute)',
          border: '1px dashed var(--t-border-strong)',
          borderRadius: 16,
          background: 'var(--t-bg-row)',
        }}
      >
        هنوز چیدمانی برای نمایش وجود ندارد.
      </div>
    );
  }

  const activeSheet = sheets[activeIndex] || sheets[0];

  // تشخیص وضعیت برش یک قطعه
  const checkIsCut = (part) => {
    if (!part || !part.id) return false;
    if (cutParts[part.id] === true) return true;
    if (cutParts[part.id]?.isCut) return true;
    if (cutPartsStatus[part.id] === true) return true;
    if (cutPartsStatus[part.id]?.isCut) return true;
    return false;
  };

  const cutCount = activeSheet.parts.filter((p) => checkIsCut(p)).length;
  const totalCount = activeSheet.parts.length;
  const isSheetDone = totalCount > 0 && cutCount === totalCount;

  const handleSaveOffcutClick = (e, idx, offcut) => {
    e.stopPropagation();
    const key = `${activeSheet.sheetNumber}-${idx}`;
    if (savedOffcuts[key]) return;

    if (onSaveOffcut) {
      onSaveOffcut({
        width: Math.round(offcut.width),
        height: Math.round(offcut.height),
        materialId,
      });
    }
    setSavedOffcuts((prev) => ({ ...prev, [key]: true }));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingTop: 4 }} dir="rtl">
      {/* ۱. ردیف تب‌های ورق‌ها */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          overflowX: 'auto',
          paddingTop: 4,
          paddingBottom: 6,
          flexShrink: 0,
        }}
        className="no-print"
      >
        {sheets.map((sheet, idx) => {
          const isActive = idx === activeIndex;
          const sheetCut = sheet.parts.filter((p) => checkIsCut(p)).length;
          const isCompleted = sheetCut === sheet.parts.length && sheet.parts.length > 0;
          const isOffcut = sheet.isOffcut;

          return (
            <button
              key={sheet.sheetNumber || idx}
              type="button"
              onClick={() => {
                setActiveIndex(idx);
                setZoom(1);
              }}
              style={{
                minWidth: 155,
                padding: '10px 12px',
                borderRadius: 12,
                border: `1px solid ${
                  isActive
                    ? 'var(--t-accent)'
                    : isCompleted
                    ? 'var(--t-success)'
                    : 'var(--t-border-strong)'
                }`,
                background: isActive
                  ? 'rgba(2, 132, 199, 0.14)'
                  : isCompleted
                  ? 'rgba(22, 163, 74, 0.14)'
                  : 'var(--t-bg-row2)',
                color: isActive ? 'var(--t-accent)' : 'var(--t-text)',
                textAlign: 'right',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
                boxShadow: isActive ? '0 2px 10px rgba(2, 132, 199, 0.22)' : 'none',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, fontWeight: 800 }}>
                <span>
                  {isCompleted ? '✓ ' : ''}{isOffcut ? `پرتی ${sheet.sheetNumber}` : `ورق ${sheet.sheetNumber}`}
                </span>
                <span style={{ color: sheet.efficiency >= 80 ? 'var(--t-success)' : 'var(--t-warning)' }}>
                  {sheet.efficiency}%
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11, color: isActive ? 'var(--t-text-soft)' : 'var(--t-text-mute)', marginTop: 4 }}>
                <span>برش: {sheetCut}/{sheet.parts.length}</span>
                <span>پرتی: {(100 - sheet.efficiency).toFixed(1)}%</span>
              </div>

              {/* نوار پیشرفت باریک پایین هر تب */}
              <div style={{ width: '100%', height: 3, background: 'var(--t-border)', borderRadius: 999, marginTop: 8, overflow: 'hidden' }}>
                <div
                  style={{
                    height: '100%',
                    width: `${(sheetCut / (sheet.parts.length || 1)) * 100}%`,
                    background: isCompleted ? '#22c55e' : 'var(--t-accent)',
                    transition: 'width 0.25s ease',
                  }}
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* ۲. هدر و کنترل‌های ورق فعال */}
      <div
        style={{
          background: 'var(--t-bg-row)',
          border: '1px solid var(--t-border)',
          borderRadius: 16,
          padding: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            borderBottom: '1px solid var(--t-border)',
            paddingBottom: 12,
            fontSize: 12,
          }}
          className="no-print"
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
            <span
              style={{
                padding: '4px 12px',
                background: activeSheet.isOffcut ? 'var(--t-warning)' : 'var(--t-accent)',
                color: '#fff',
                fontWeight: 800,
                borderRadius: 8,
              }}
            >
              {activeSheet.isOffcut ? `پرتی انبار (${activeSheet.sheetNumber})` : `ورق ${activeSheet.sheetNumber} از ${sheets.length}`}
            </span>

            <span style={{ color: 'var(--t-text-soft2)', fontFamily: 'monospace' }} dir="ltr">
              {activeSheet.width} × {activeSheet.height} mm
            </span>

            <span style={{ color: 'var(--t-success-light)', fontWeight: 700 }}>
              راندمان: {activeSheet.efficiency}%
            </span>

            {activeSheet.usableOffcutPercent != null && (
              <span style={{ color: 'var(--t-warning-light)', fontSize: 11.5, fontWeight: 600 }}>
                پرتی قابل‌استفاده: {activeSheet.usableOffcutPercent}%
              </span>
            )}

            {activeSheet.sawLossPercent != null && (
              <span style={{ color: 'var(--t-text-mute)', fontSize: 11 }}>
                تیغ اره: {activeSheet.sawLossPercent}%
              </span>
            )}

            <span style={{ color: 'var(--t-danger-light)', fontSize: 11.5 }}>
              دورریز: {activeSheet.scrapPercent != null ? activeSheet.scrapPercent : (100 - activeSheet.efficiency).toFixed(1)}%
            </span>

            <span style={{ color: isSheetDone ? 'var(--t-success-light)' : 'var(--t-accent-light)', fontWeight: 700 }}>
              برش‌خورده: {cutCount}/{totalCount}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {/* کنترل توالی برش دورکن و لیبل R1..Rk */}
            <button
              type="button"
              onClick={() => setShowCutSequence((v) => !v)}
              style={{
                padding: '6px 10px',
                background: showCutSequence ? 'rgba(239, 68, 68, 0.16)' : 'var(--t-bg-row2)',
                color: showCutSequence ? '#ef4444' : 'var(--t-text-mute)',
                fontWeight: 700,
                fontSize: 11.5,
                borderRadius: 8,
                border: `1px solid ${showCutSequence ? '#ef4444' : 'var(--t-border-strong)'}`,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
              title="نمایش خطوط و شماره مراحل برش سرتاسری دورکن روی نقشه"
            >
              <Scissors size={13} />
              <span>توالی برش ({cutSequence.length})</span>
            </button>

            {onPrintOffcutLabels && usableOffcutsForSheet.length > 0 && (
              <button
                type="button"
                onClick={() => onPrintOffcutLabels(usableOffcutsForSheet)}
                style={{
                  padding: '6px 10px',
                  background: 'rgba(217, 119, 6, 0.16)',
                  color: 'var(--t-warning)',
                  fontWeight: 700,
                  fontSize: 11.5,
                  borderRadius: 8,
                  border: '1px solid var(--t-warning)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                }}
                title="چاپ لیبل ۵×۵ بارکددار برای تیکه‌های باقی‌مانده R1..Rk این ورق"
              >
                <Printer size={13} />
                <span>لیبل R1..Rk ({usableOffcutsForSheet.length})</span>
              </button>
            )}

            {/* کنترل‌های زوم */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                background: 'var(--t-bg-row2)',
                borderRadius: 8,
                border: '1px solid var(--t-border-strong)',
                overflow: 'hidden',
              }}
            >
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
                style={zoomBtnStyle}
                title="کوچک‌نمایی"
              >
                -
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                style={{ ...zoomBtnStyle, padding: '4px 8px', fontSize: 11, fontFamily: 'monospace' }}
                title="اندازه اصلی ۱۰۰٪"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                style={zoomBtnStyle}
                title="بزرگ‌نمایی"
              >
                +
              </button>
            </div>

            {onExportSheetDxf && (
              <button
                type="button"
                onClick={() => onExportSheetDxf(activeSheet)}
                style={{
                  padding: '6px 12px',
                  background: 'var(--t-bg-row2)',
                  color: 'var(--t-accent-light)',
                  fontWeight: 700,
                  fontSize: 12,
                  borderRadius: 8,
                  border: '1px solid var(--t-accent)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                }}
                title="دانلود فایل DXF این ورق شامل خطوط برش و ماشین‌کاری CNC"
              >
                <Cpu size={14} />
                <span>DXF ورق</span>
              </button>
            )}

            {onExportSheetExcel && (
              <button
                type="button"
                onClick={() => onExportSheetExcel(activeSheet)}
                style={{
                  padding: '6px 12px',
                  background: '#059669',
                  color: '#ffffff',
                  fontWeight: 700,
                  fontSize: 12,
                  borderRadius: 8,
                  border: '1px solid #10b981',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                }}
                title="دانلود لیست قطعات و مراحل ساخت این ورق در اکسل"
              >
                <FileSpreadsheet size={14} />
                <span>اکسل ورق</span>
              </button>
            )}

            {onPrintSheetLabels && (
              <button
                type="button"
                onClick={() => onPrintSheetLabels(activeSheet)}
                style={{
                  padding: '6px 14px',
                  background: 'var(--t-accent)',
                  color: '#fff',
                  fontWeight: 700,
                  fontSize: 12,
                  borderRadius: 8,
                  border: 'none',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <span>چاپ لیبل‌های ورق ({totalCount})</span>
              </button>
            )}
          </div>
        </div>

        {/* اعلان اتمام برش ورق و دکمه رفتن به ورق بعدی */}
        {isSheetDone && activeIndex < sheets.length - 1 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '10px 16px',
              background: 'rgba(34, 197, 94, 0.15)',
              border: '1px solid rgba(34, 197, 94, 0.4)',
              borderRadius: 12,
              fontSize: 12,
              color: 'var(--t-success-light)',
              fontWeight: 700,
            }}
            className="no-print"
          >
            <span>تمام {totalCount} قطعه این ورق برش داده شدند.</span>
            <button
              type="button"
              onClick={() => {
                setActiveIndex(activeIndex + 1);
                setZoom(1);
              }}
              style={{
                padding: '6px 14px',
                background: 'var(--t-success)',
                color: '#fff',
                fontWeight: 700,
                borderRadius: 8,
                border: 'none',
                cursor: 'pointer',
              }}
            >
              رفتن به ورق {sheets[activeIndex + 1].sheetNumber} ←
            </button>
          </div>
        )}

        {/* ۳. بدنه دو ستونه: نقشه بزرگ SVG (راست - ۷۵٪) + لیست قطعات (چپ - ۲۵٪) */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr) 300px',
            gap: 16,
            alignItems: 'start',
          }}
        >
          {/* ستون راست (۷۵٪): نقشه بزرگ SVG با نسبت واقعی ابعاد */}
          <div
            style={{
              overflow: 'auto',
              borderRadius: 12,
              border: activeSheet.isOffcut ? '2px dashed var(--t-warning)' : '1px solid var(--t-border-strong)',
              background: 'var(--t-bg-app)',
              padding: 12,
              minHeight: 420,
              maxHeight: 'calc(100vh - 220px)',
            }}
          >
            <div
              style={{
                width: `${zoom * 100}%`,
                minWidth: '100%',
                aspectRatio: `${activeSheet.width} / ${activeSheet.height}`,
                transition: 'width 150ms ease',
                margin: '0 auto',
              }}
            >
              <svg
                viewBox={`0 0 ${activeSheet.width} ${activeSheet.height}`}
                style={{
                  width: '100%',
                  height: '100%',
                  display: 'block',
                  userSelect: 'none',
                }}
              >
                <defs>
                  <pattern
                    id={`hatch-active-${activeSheet.sheetNumber}`}
                    width="32"
                    height="32"
                    patternTransform="rotate(45 0 0)"
                    patternUnits="userSpaceOnUse"
                  >
                    <line x1="0" y1="0" x2="0" y2="32" stroke="var(--t-border-strong)" strokeWidth="6" />
                  </pattern>
                </defs>

                {/* پس‌زمینه ورق خام */}
                <rect
                  x="0"
                  y="0"
                  width={activeSheet.width}
                  height={activeSheet.height}
                  fill="var(--t-bg-panel)"
                />

                {/* حاشیه دوربری ورق (Trim) */}
                {activeSheet.trim > 0 && (
                  <rect
                    x={activeSheet.trim}
                    y={activeSheet.trim}
                    width={activeSheet.usableWidth}
                    height={activeSheet.usableHeight}
                    fill="none"
                    stroke="var(--t-text-faint2)"
                    strokeWidth="2"
                    strokeDasharray="16 16"
                  />
                )}

                {/* پرتی‌ها */}
                {activeSheet.offcuts &&
                  activeSheet.offcuts.map((offcut, idx) => {
                    const shortSide = Math.min(offcut.width, offcut.height);
                    const longSide = Math.max(offcut.width, offcut.height);
                    const isUsable = shortSide >= 200 && longSide >= 400;
                    const isSaved = Boolean(savedOffcuts[`${activeSheet.sheetNumber}-${idx}`]);
                    const cx = offcut.x + offcut.width / 2;
                    const cy = offcut.y + offcut.height / 2;

                    return (
                      <g key={`offcut-${idx}`}>
                        <rect
                          x={offcut.x}
                          y={offcut.y}
                          width={offcut.width}
                          height={offcut.height}
                          fill={
                            isUsable
                              ? isSaved
                                ? '#064e3b'
                                : '#451a03'
                              : `url(#hatch-active-${activeSheet.sheetNumber})`
                          }
                          stroke={isUsable ? (isSaved ? 'var(--t-success)' : 'var(--t-warning-light)') : 'var(--t-text-faint2)'}
                          strokeWidth={isUsable ? '4' : '2'}
                          strokeDasharray="12 8"
                        />
                        {offcut.width >= 150 && offcut.height >= 90 && (
                            <text
                              x={cx}
                              y={isUsable && onSaveOffcut ? cy - 26 : cy}
                              textAnchor="middle"
                              dominantBaseline="middle"
                              direction="ltr"
                              unicodeBidi="plaintext"
                              fill={isUsable ? '#fcd34d' : 'var(--t-text-faint)'}
                              fontSize={Math.min(34, offcut.width / 7, offcut.height / 4)}
                              fontWeight={isUsable ? '800' : '600'}
                            >
                              {`${offcut.code ? `${offcut.code}: ` : ''}${Math.round(offcut.width)} × ${Math.round(offcut.height)}`}
                            </text>
                        )}
                        {isUsable && onSaveOffcut && (
                          <g
                            onClick={(e) => handleSaveOffcutClick(e, idx, offcut)}
                            style={{ cursor: isSaved ? 'default' : 'pointer' }}
                          >
                            <rect
                              x={cx - Math.min(130, (offcut.width - 20) / 2)}
                              y={cy + 6}
                              width={Math.min(260, offcut.width - 20)}
                              height="48"
                              rx="10"
                              fill={isSaved ? 'var(--t-success)' : 'var(--t-warning)'}
                            />
                            <text
                              x={cx}
                              y={cy + 30}
                              textAnchor="middle"
                              dominantBaseline="middle"
                              fill="#ffffff"
                              fontSize="22"
                              fontWeight="700"
                            >
                              {isSaved ? '✓ ذخیره شد' : '+ انبار پرتی'}
                            </text>
                          </g>
                        )}
                      </g>
                    );
                  })}

                {/* قطعات ورق */}
                {activeSheet.parts.map((part, idx) => {
                  const isCut = checkIsCut(part);
                  const isHovered = hoveredPartId === part.id;
                  const isTallBox = part.height > part.width * 1.35;
                  const majorSide = isTallBox ? part.height : part.width;
                  const minorSide = isTallBox ? part.width : part.height;
                  const fontSize = Math.max(12, Math.min(38, minorSide * 0.23, majorSide / 11));
                  const showText = majorSide >= 110 && minorSide >= 65;
                  const cx = part.x + part.width / 2;
                  const cy = part.y + part.height / 2;
                  const clipId = `clip-sheet-${activeSheet.sheetNumber}-p-${idx}`;

                  return (
                    <g
                      key={`${part.id || 'p'}_${idx}`}
                      onMouseEnter={() => setHoveredPartId(part.id)}
                      onMouseLeave={() => setHoveredPartId(null)}
                      onClick={() => onPartClick && onPartClick(part, idx, totalCount)}
                      style={{ cursor: 'pointer' }}
                    >
                      <defs>
                        <clipPath id={clipId}>
                          <rect x={part.x + 3} y={part.y + 3} width={Math.max(1, part.width - 6)} height={Math.max(1, part.height - 6)} />
                        </clipPath>
                      </defs>

                      <rect
                        x={part.x}
                        y={part.y}
                        width={part.width}
                        height={part.height}
                        fill={
                          isHovered
                            ? 'var(--t-accent)'
                            : isCut
                            ? '#7f1d1d'
                            : 'var(--t-border)'
                        }
                        stroke={
                          isHovered
                            ? 'var(--t-accent-light)'
                            : isCut
                            ? 'var(--t-danger)'
                            : 'var(--t-accent-light)'
                        }
                        strokeWidth={isHovered ? '8' : '3'}
                      />

                      {/* خطوط نوار PVC (نارنجی) */}
                      {part.edges?.top && (
                        <line x1={part.x} y1={part.y + 5} x2={part.x + part.width} y2={part.y + 5} stroke="#f97316" strokeWidth="10" />
                      )}
                      {part.edges?.bottom && (
                        <line x1={part.x} y1={part.y + part.height - 5} x2={part.x + part.width} y2={part.y + part.height - 5} stroke="#f97316" strokeWidth="10" />
                      )}
                      {part.edges?.left && (
                        <line x1={part.x + 5} y1={part.y} x2={part.x + 5} y2={part.y + part.height} stroke="#f97316" strokeWidth="10" />
                      )}
                      {part.edges?.right && (
                        <line x1={part.x + part.width - 5} y1={part.y} x2={part.x + part.width - 5} y2={part.y + part.height} stroke="#f97316" strokeWidth="10" />
                      )}

                      {showText && (
                        <g clipPath={`url(#${clipId})`}>
                          <g transform={isTallBox ? `rotate(-90 ${cx} ${cy})` : undefined}>
                            <text
                              x={cx}
                              y={cy - fontSize * 0.55}
                              textAnchor="middle"
                              dominantBaseline="middle"
                              direction="ltr"
                              unicodeBidi="plaintext"
                              fill="var(--t-text)"
                              fontSize={fontSize}
                              fontWeight="700"
                            >
                              {`#${idx + 1} ${part.name}${part.rotated ? ' ↻' : ''}`}
                            </text>
                            <text
                              x={cx}
                              y={cy + fontSize * 0.65}
                              textAnchor="middle"
                              dominantBaseline="middle"
                              fill={isHovered ? '#e0f2fe' : 'var(--t-text-mute)'}
                              fontSize={fontSize * 0.85}
                              fontWeight="600"
                            >
                              {part.width} × {part.height}
                            </text>
                          </g>
                        </g>
                      )}
                    </g>
                  );
                })}

                {/* خطوط و شماره گام‌های برش سرتاسری دورکن (Guillotine Cut Sequence) */}
                {showCutSequence &&
                  cutSequence.map((c) => {
                    const isHi = hoveredCutStep === c.step || focusCutStep === c.step;
                    const dimmed = focusCutStep !== null && !isHi;
                    const isDense = cutSequence.length > 14;
                    const mx = (c.x1 + c.x2) / 2;
                    const my = (c.y1 + c.y2) / 2;
                    const baseR = Math.max(14, Math.min(isDense ? 24 : 32, Math.round(Math.min(activeSheet.width, activeSheet.height) / (isDense ? 68 : 52))));
                    return (
                      <g
                        key={`cut-${c.step}`}
                        onMouseEnter={() => setHoveredCutStep(c.step)}
                        onMouseLeave={() => setHoveredCutStep(null)}
                        onClick={(e) => {
                          e.stopPropagation();
                          setFocusCutStep((prev) => (prev === c.step ? null : c.step));
                        }}
                        style={{ pointerEvents: 'visibleStroke', cursor: 'pointer', opacity: dimmed ? 0.16 : isHi ? 1 : isDense ? 0.65 : 0.88 }}
                      >
                        <line
                          x1={c.x1}
                          y1={c.y1}
                          x2={c.x2}
                          y2={c.y2}
                          stroke={isHi ? '#fbbf24' : '#ef4444'}
                          strokeWidth={isHi ? 10 : 4}
                          strokeDasharray="16 8"
                        />
                        <circle
                          cx={mx}
                          cy={my}
                          r={isHi ? baseR * 1.3 : baseR}
                          fill={isHi ? '#d97706' : '#dc2626'}
                          stroke="#ffffff"
                          strokeWidth="3"
                        />
                        <text
                          x={mx}
                          y={my}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          fill="#ffffff"
                          fontSize={Math.round((isHi ? baseR * 1.2 : baseR) * 1.05)}
                          fontWeight="800"
                          fontFamily="monospace"
                        >
                          {c.step}
                        </text>
                      </g>
                    );
                  })}
              </svg>
            </div>

            {showCutSequence && cutSequence.length > 0 && (
              <div
                className="no-print"
                style={{
                  marginTop: 10,
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'var(--t-bg-panel)',
                  border: '1px solid var(--t-border)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 6,
                  alignItems: 'center',
                }}
              >
                <span style={{ fontSize: 11, fontWeight: 800, color: '#ef4444' }}>
                  گام‌های برش دورکن:
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setFocusCutStep((prev) =>
                      prev === null ? 1 : prev <= 1 ? null : prev - 1
                    )
                  }
                  style={{
                    fontSize: 10,
                    padding: '2px 7px',
                    borderRadius: 5,
                    border: '1px solid var(--t-border-strong)',
                    background: 'var(--t-bg-deep)',
                    color: 'var(--t-text)',
                    cursor: 'pointer',
                  }}
                >
                  ◀ قبلی
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setFocusCutStep((prev) =>
                      prev === null ? 1 : prev >= cutSequence.length ? null : prev + 1
                    )
                  }
                  style={{
                    fontSize: 10,
                    padding: '2px 7px',
                    borderRadius: 5,
                    border: '1px solid var(--t-border-strong)',
                    background: 'var(--t-bg-deep)',
                    color: 'var(--t-text)',
                    cursor: 'pointer',
                  }}
                >
                  بعدی ▶
                </button>
                {focusCutStep !== null && (
                  <button
                    type="button"
                    onClick={() => setFocusCutStep(null)}
                    style={{
                      fontSize: 10,
                      padding: '2px 7px',
                      borderRadius: 5,
                      border: '1px solid var(--t-accent)',
                      background: 'var(--t-accent)',
                      color: '#fff',
                      cursor: 'pointer',
                    }}
                  >
                    نمایش همه ({cutSequence.length})
                  </button>
                )}
                {cutSequence.map((c) => {
                  const isHi = hoveredCutStep === c.step || focusCutStep === c.step;
                  return (
                    <button
                      type="button"
                      key={`cutchip-${c.step}`}
                      onMouseEnter={() => setHoveredCutStep(c.step)}
                      onMouseLeave={() => setHoveredCutStep(null)}
                      onClick={() => setFocusCutStep((prev) => (prev === c.step ? null : c.step))}
                      style={{
                        fontSize: 10.5,
                        padding: '2px 7px',
                        borderRadius: 5,
                        cursor: 'pointer',
                        border: `1px solid ${isHi ? '#f59e0b' : 'var(--t-border-strong)'}`,
                        background: isHi ? 'rgba(245, 158, 11, 0.22)' : 'var(--t-bg-row)',
                        color: 'var(--t-text-soft)',
                      }}
                    >
                      <strong>{c.step}.</strong> {c.axis === 'V' ? 'عمودی' : 'افقی'} {c.coordMm}mm
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* ستون چپ (۲۵٪): لیست تعاملی قطعات همین ورق با شماره‌گذاری مشترک */}
          <div
            style={{
              background: 'var(--t-bg-app)',
              border: '1px solid var(--t-border)',
              borderRadius: 12,
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              minHeight: 420,
              maxHeight: 'calc(100vh - 220px)',
            }}
            className="no-print"
          >
            <div
              style={{
                padding: '10px 14px',
                background: 'var(--t-bg-panel)',
                borderBottom: '1px solid var(--t-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: 12,
                fontWeight: 700,
                color: 'var(--t-text-soft)',
              }}
            >
              <span>قطعات ورق {activeSheet.sheetNumber}</span>
              <span style={{ color: 'var(--t-text-mute)', fontWeight: 400 }}>{totalCount} قطعه</span>
            </div>

            <div
              style={{
                overflowY: 'auto',
                padding: 6,
                display: 'flex',
                flexDirection: 'column',
                gap: 5,
              }}
            >
              {activeSheet.parts.map((part, idx) => {
                const isCut = checkIsCut(part);
                const isHovered = hoveredPartId === part.id;

                return (
                  <div
                    key={`${part.id || 'p'}_${idx}`}
                    onMouseEnter={() => setHoveredPartId(part.id)}
                    onMouseLeave={() => setHoveredPartId(null)}
                    onClick={() => onPartClick && onPartClick(part, idx, totalCount)}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 8,
                      fontSize: 12,
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      border: `1px solid ${
                        isHovered
                          ? 'var(--t-accent)'
                          : isCut
                          ? 'rgba(225, 29, 72, 0.4)'
                          : 'var(--t-border)'
                      }`,
                      background: isHovered
                        ? 'rgba(2, 132, 199, 0.25)'
                        : isCut
                        ? 'rgba(127, 29, 29, 0.3)'
                        : 'var(--t-bg-panel)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <span
                        style={{
                          fontWeight: 700,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          unicodeBidi: 'plaintext',
                          textDecoration: isCut ? 'line-through' : 'none',
                          color: isCut ? 'var(--t-danger-light)' : 'var(--t-text)',
                        }}
                      >
                        {`#${idx + 1} ${part.name}`}
                      </span>
                      <span
                        style={{
                          flexShrink: 0,
                          padding: '2px 6px',
                          borderRadius: 4,
                          fontSize: 10,
                          fontWeight: 800,
                          background: isCut ? 'rgba(239, 68, 68, 0.2)' : 'rgba(34, 197, 94, 0.2)',
                          color: isCut ? 'var(--t-danger-light)' : 'var(--t-success-light)',
                        }}
                      >
                        {isCut ? 'بریده شد' : 'مانده'}
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11, color: 'var(--t-text-mute)', marginTop: 4 }}>
                      <span style={{ fontFamily: 'monospace' }} dir="ltr">
                        {part.width} × {part.height}
                      </span>
                      <span style={{ fontSize: 10 }}>{part.rotated ? 'چرخش ۹۰°' : 'جهت اصلی'}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const zoomBtnStyle = {
  background: 'transparent',
  border: 'none',
  color: 'var(--t-text-soft2)',
  cursor: 'pointer',
  padding: '4px 8px',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontSize: 12,
  fontWeight: 700,
};

export default TabbedSheetsView;
