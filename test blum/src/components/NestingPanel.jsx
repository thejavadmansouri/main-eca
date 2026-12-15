import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { useDoorStore } from '../store/useDoorStore';
import { calculateCabinetParts } from '../utils/cutlistCalculator';
import { STANDARD_SHEETS } from '../utils/nestingEngine';
import { MATERIALS_CATALOG } from '../utils/materialsConfig';
import {
  optimizeMultiMaterial,
  saveOffcutToInventory,
  getInventoryOffcuts,
  settleOffcutInventory,
  collectUsableOffcutsFromGroups,
} from '../utils/offcutInventory';
import {
  generateDefaultWorkflow,
  STATION_COLORS,
} from '../utils/workflowGenerator';
import { printPartLabel, printMultipleLabels, printOffcutLabels } from '../utils/printLabel5x5';
import { PartWorkflowModal } from './PartWorkflowModal';
import { QuickEntryGrid } from './QuickEntryGrid';
import { OffcutInventoryPanel } from './OffcutInventoryPanel';
import { TabbedSheetsView } from './TabbedSheetsView';
import { NestingExportModal } from './NestingExportModal';
import { CncSuggestionsPanel } from './CncSuggestionsPanel';
import { NumericInput } from './NumericInput';
import {
  downloadSingleSheetDXF,
  downloadAllSheetsDXF,
} from '../utils/exportNestingDxf';
import {
  downloadNestingFullCSV,
  downloadSheetCSV,
} from '../utils/exportNestingCsv';
import {
  Scissors,
  Printer,
  CheckCircle2,
  Layers,
  Keyboard,
  CheckSquare,
  Workflow,
  RotateCcw,
  Archive,
  Download,
  FileSpreadsheet,
  Cpu,
  SlidersHorizontal,
  Warehouse,
} from 'lucide-react';
import { KardoSheetStockPanel } from './KardoSheetStockPanel';

function buildNestingCsvAccessors(multiResult, getPartWorkflow, isPartCut) {
  const partMetaMap = new WeakMap();
  (multiResult?.groups || []).forEach((group) => {
    (group.sheets || []).forEach((sheet, sheetIndex) => {
      (sheet.parts || []).forEach((part, instIdx) => {
        if (part && typeof part === 'object') {
          partMetaMap.set(part, {
            materialId: group.materialId,
            sheetIndex,
            instIdx,
          });
        }
      });
    });
  });

  return {
    getWorkflow: (part, sheetIndex, instIdx) => {
      const meta = part && typeof part === 'object' ? partMetaMap.get(part) : null;
      const sIdx = typeof sheetIndex === 'number' ? sheetIndex : (meta?.sheetIndex ?? 0);
      const pIdx = typeof instIdx === 'number' ? instIdx : (meta?.instIdx ?? 0);
      return getPartWorkflow(part, sIdx, pIdx, meta?.materialId);
    },
    isPartCut: (part, sheetIndex, instIdx) => {
      const meta = part && typeof part === 'object' ? partMetaMap.get(part) : null;
      const sIdx = typeof sheetIndex === 'number' ? sheetIndex : (meta?.sheetIndex ?? 0);
      const pIdx = typeof instIdx === 'number' ? instIdx : (meta?.instIdx ?? 0);
      return isPartCut(part, sIdx, pIdx, meta?.materialId);
    },
  };
}

export function NestingPanel() {
  const s = useDoorStore();

  // وضعیت‌های محلی پنل
  const source = s.nestingSource || 'current'; // 'current' | 'all' | 'quick'
  const setSource = useCallback((nextSource) => s.setParam('nestingSource', nextSource), [s]);
  const [activeMaterialId, setActiveMaterialId] = useState(null); // متریال انتخاب‌شده
  const [sheetSizeKey, setSheetSizeKey] = useState('3660x1830');
  const [customSheetW, setCustomSheetW] = useState(2500);
  const [customSheetH, setCustomSheetH] = useState(2000);
  const [kerf, setKerf] = useState(4);
  const [trim, setTrim] = useState(10);
  const [rotationMode, setRotationMode] = useState('smart'); // 'smart' | 'free' | 'lock'
  const [showOffcuts, setShowOffcuts] = useState(true);
  const [showQuickEntry, setShowQuickEntry] = useState(false);
  const [showCutSettings, setShowCutSettings] = useState(false);
  const [showInventoryPanel, setShowInventoryPanel] = useState(false);
  const [showErpStockPanel, setShowErpStockPanel] = useState(false);
  const [showCncSuggestions, setShowCncSuggestions] = useState(false);

  // تنظیمات کسر خودکار ضخامت نوار PVC
  const [deductPvc, setDeductPvc] = useState(true);
  const [pvcThickness, setPvcThickness] = useState(2); // پیش‌فرض ۲ میل

  // پرتی‌های فعال انتخاب‌شده از انبار و رفرش انبار
  const [activeOffcuts, setActiveOffcuts] = useState(() => getInventoryOffcuts());
  const [inventoryVersion, setInventoryVersion] = useState(0);
  const [offcutNotice, setOffcutNotice] = useState('');
  const [lastSettledOffcuts, setLastSettledOffcuts] = useState([]);

  // مدیریت پاپ‌آپ و مودال قطعه انتخاب‌شده
  const [activePartForModal, setActivePartForModal] = useState(null);
  const [selectedPartQuickAction, setSelectedPartQuickAction] = useState(null);

  // مدیریت برگه فعال و مدال صدور فایل‌های صنعتی (چاپ PDF، DXF و اکسل)
  const [activeSheetIndex, setActiveSheetIndex] = useState(0);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [exportModalTab, setExportModalTab] = useState('print');
  const [confirmResetCutOpen, setConfirmResetCutOpen] = useState(false);

  // گردآوری قطعات خام بر اساس منبع انتخابی (بدون وابستگی به s.nestingResult تا از چرخه مجدد جلوگیری شود)
  const allRawParts = useMemo(() => {
    if (source === 'quick') {
      return (s.quickEntryParts || []).map((p) => ({
        ...p,
        length: p.length || p.width,
        materialId: p.materialId || 'white_16',
      }));
    }

    if (source === 'current') {
      if (s.mode === 'cabinet') {
        return calculateCabinetParts({
          cabWidth: s.cabWidth,
          cabHeight: s.cabHeight,
          cabDepth: s.cabDepth,
          cabThickness: s.cabThickness,
          cabDoorGap: s.cabDoorGap,
          cabType: s.cabType,
          topConstruction: s.topConstruction,
          plinthHeight: s.plinthHeight,
          frontType: s.frontType,
          drawerCount: s.drawerCount,
          shelvesCount: s.shelvesCount,
          hasPartition: s.hasPartition,
          materialType: s.materialType,
          style: s.style,
        }).parts;
      }
      const isWoodDoor = s.materialType !== 'solid';
      const doorMatId = s.materialType === 'walnut' ? 'walnut_18' : isWoodDoor ? 'oak_18' : 'white_16';
      return [
        {
          id: `door-single-${s.style}-${s.width}x${s.height}`,
          name: `درب ${s.style}`,
          count: 1,
          length: s.height,
          width: s.width,
          thickness: s.thickness,
          material: isWoodDoor ? (doorMatId === 'walnut_18' ? 'گردو طبیعی / روکش چوب (۱۸ میل)' : 'بلوط طبیعی / روکش چوب (۱۸ میل)') : 'ام‌دی‌اف سفید صابونی (۱۶ میل)',
          materialId: doorMatId,
          allowRotation: !isWoodDoor,
          isDoor: true,
          isCnc: s.style !== 'flat',
          miter: 'none',
          liner: 'none',
          steelStrip: 'none',
          edges: { top: true, bottom: true, left: true, right: true },
          edgeThickness: 2,
        },
      ];
    }

    const list = [];
    (s.orderList || []).forEach((order) => {
      if (order.parts && order.parts.length > 0) {
        order.parts.forEach((p) => {
          list.push({
            ...p,
            id: p.id || `order-${order.id}-${p.name}`,
            count: p.count * (order.quantity || 1),
            materialId: p.materialId || (p.isDoor ? 'oak_18' : 'white_16'),
            material: p.material || order.materialType || 'ام‌دی‌اف سفید صابونی (۱۶ میل)',
          });
        });
      } else {
        list.push({
          id: `order-part-${order.id}`,
          name: order.title || `قطعه ${order.style}`,
          count: order.quantity || 1,
          length: order.height,
          width: order.width,
          thickness: order.thickness,
          materialId: order.itemType === 'door' ? 'oak_18' : 'white_16',
          material: order.materialType || 'ام‌دی‌اف سفید صابونی (۱۶ میل)',
          allowRotation: order.materialType === 'solid',
          isDoor: order.itemType === 'door',
          edges: { top: true, bottom: true, left: true, right: true },
          edgeThickness: 2,
        });
      }
    });
    return list;
  }, [
    source,
    s.quickEntryParts,
    s.orderList,
    s.mode,
    s.cabWidth,
    s.cabHeight,
    s.cabDepth,
    s.cabThickness,
    s.cabDoorGap,
    s.cabType,
    s.topConstruction,
    s.plinthHeight,
    s.frontType,
    s.drawerCount,
    s.shelvesCount,
    s.hasPartition,
    s.materialType,
    s.style,
    s.width,
    s.height,
    s.thickness,
  ]);

  // بهینه‌سازی چندمتریاله (Multi-Material Nesting)
  const sheetDef = useMemo(() => {
    if (sheetSizeKey === 'custom') {
      const w = Math.max(500, Number(customSheetW) || 2500);
      const h = Math.max(500, Number(customSheetH) || 2000);
      return { name: `ورق دلخواه (${w}×${h})`, width: w, height: h };
    }
    return STANDARD_SHEETS[sheetSizeKey] || STANDARD_SHEETS['3660x1830'];
  }, [sheetSizeKey, customSheetW, customSheetH]);

  const mergedCatalog = useMemo(() => {
    const cat = { ...MATERIALS_CATALOG };
    (s.catalogs?.materials || []).forEach((m) => {
      if (m?.id) cat[m.id] = { ...cat[m.id], ...m };
    });
    return cat;
  }, [s.catalogs?.materials]);

  const multiResult = useMemo(() => {
    if (!allRawParts || allRawParts.length === 0) {
      return { groups: [], grandTotalSheets: 0, grandTotalOffcutsUsed: 0, grandTotalParts: 0 };
    }

    return optimizeMultiMaterial(allRawParts, {
      catalog: mergedCatalog,
      inventoryOffcuts: activeOffcuts,
      deductPvc,
      pvcThickness,
      overrideSheetWidth: sheetDef.width,
      overrideSheetHeight: sheetDef.height,
      kerf,
      trim,
      rotationMode,
    });
  }, [allRawParts, mergedCatalog, activeOffcuts, deductPvc, pvcThickness, sheetDef, kerf, trim, rotationMode]);

  // همگام‌سازی نتیجه قطعی Nesting با استور برای فاکتور و پل کاردو (همراه با sawState و lockedAt برای نقشه برش قفل‌شده)
  useEffect(() => {
    if (multiResult?.groups?.length > 0) {
      useDoorStore.setState({
        nestingResult: {
          ...multiResult,
          source,
          lockedAt: new Date().toISOString(),
          sawState: {
            sheetWidthMm: sheetDef.width,
            sheetHeightMm: sheetDef.height,
            kerfMm: kerf,
            trimMm: trim,
            deductPvc: Boolean(deductPvc),
          },
        },
      });
    }
  }, [source, multiResult, sheetDef.width, sheetDef.height, kerf, trim, deductPvc]);

  const activeGroup = useMemo(() => {
    return (
      multiResult.groups.find((g) => g.materialId === activeMaterialId) ||
      multiResult.groups[0] ||
      null
    );
  }, [multiResult, activeMaterialId]);

  const safeSheetIndex =
    activeGroup && activeGroup.sheets && activeSheetIndex < activeGroup.sheets.length
      ? activeSheetIndex
      : 0;

  const currentActiveSheet = useMemo(() => {
    if (!activeGroup || !activeGroup.sheets || activeGroup.sheets.length === 0) return null;
    return activeGroup.sheets[safeSheetIndex] || activeGroup.sheets[0];
  }, [activeGroup, safeSheetIndex]);

  // تولید کلید یکتا برای ذخیره وضعیت برش قطعه
  const getPartKey = useCallback(
    (part, sIdx, pIdx, materialId = activeGroup?.materialId) => {
      return part.id || `${materialId}-${part.name}-${part.width}x${part.height}-${sIdx}-${pIdx}`;
    },
    [activeGroup?.materialId]
  );

  const isPartCut = useCallback(
    (part, sIdx, pIdx, materialId = activeGroup?.materialId) => {
      const key = getPartKey(part, sIdx, pIdx, materialId);
      return Boolean(s.cutPartsStatus[key]?.isCut);
    },
    [getPartKey, s.cutPartsStatus, activeGroup?.materialId]
  );

  const getPartWorkflow = useCallback(
    (part, sIdx, pIdx, materialId = activeGroup?.materialId) => {
      const key = getPartKey(part, sIdx, pIdx, materialId);
      return s.partWorkflows[key] || s.partWorkflows[part.name] || generateDefaultWorkflow(part);
    },
    [getPartKey, s.partWorkflows, activeGroup?.materialId]
  );

  const multiCsvAccessors = useMemo(
    () => buildNestingCsvAccessors(multiResult, getPartWorkflow, isPartCut),
    [multiResult, getPartWorkflow, isPartCut]
  );

  // چاپ فوری لیبل ۵×۵ و تغییر خودکار وضعیت به «بریده شد»
  const handleInstantPrintAndCut = async (part, sIdx, pIdx, totalInSheet) => {
    const key = getPartKey(part, sIdx, pIdx);
    const wf = getPartWorkflow(part, sIdx, pIdx);

    await printPartLabel({
      part,
      orderName: s.mode === 'cabinet' ? 'پروژه کابینت ۳D' : 'سفارش درب CNC',
      partIndex: pIdx + 1,
      totalParts: totalInSheet,
      workflow: wf,
    });

    s.markPartCut(key, true);
    setSelectedPartQuickAction(null);
  };

  const handleToggleCut = (part, sIdx, pIdx, e) => {
    if (e) e.stopPropagation();
    const key = getPartKey(part, sIdx, pIdx);
    s.togglePartCut(key);
  };

  const handleOpenWorkflowModal = (part, sIdx, pIdx, totalInSheet) => {
    const key = getPartKey(part, sIdx, pIdx);
    const wf = getPartWorkflow(part, sIdx, pIdx);

    setActivePartForModal({
      part: { ...part, id: key },
      key,
      workflow: wf,
      index: pIdx + 1,
      total: totalInSheet,
    });
    setSelectedPartQuickAction(null);
  };

  // چاپ گروهی تمام لیبل‌های ورق
  const handleBatchPrintSheet = async (sheet, sIdx) => {
    const partsWithWf = sheet.parts.map((p, pIdx) => ({
      ...p,
      id: getPartKey(p, sIdx, pIdx),
      workflow: getPartWorkflow(p, sIdx, pIdx),
    }));

    await printMultipleLabels({
      parts: partsWithWf,
      orderName: s.mode === 'cabinet' ? 'پروژه کابینت ۳D' : 'سفارش کارگاهی',
    });

    sheet.parts.forEach((p, pIdx) => {
      s.markPartCut(getPartKey(p, sIdx, pIdx), true);
    });
  };

  // تسویه خودکار انبار پرتی‌ها: کسر مصرف‌شده‌ها و ثبت R1..Rkهای جدید
  const handleSettleOffcuts = () => {
    const collected = collectUsableOffcutsFromGroups(multiResult.groups);
    const res = settleOffcutInventory({
      groups: multiResult.groups,
      removeConsumed: true,
      addNewOffcuts: true,
    });
    setActiveOffcuts(res.updatedOffcuts);
    setLastSettledOffcuts(collected);
    setInventoryVersion((v) => v + 1);
    setOffcutNotice(
      `انبار تیکه‌ها به‌روزرسانی شد: ${res.removedCount} تیکه مصرفی کسر و ${res.addedCount} تیکه جدید (R1..Rk) ثبت شد ✓`
    );
    setTimeout(() => setOffcutNotice(''), 6000);
  };

  // محاسبه آمار زنده برش برای متریال انتخابی
  const currentGroupCutStats = useMemo(() => {
    if (!activeGroup) return { total: 0, cut: 0, percent: 0 };
    let total = 0;
    let cut = 0;
    (activeGroup.sheets || []).forEach((sheet, sIdx) => {
      sheet.parts.forEach((p, pIdx) => {
        total++;
        if (isPartCut(p, sIdx, pIdx)) cut++;
      });
    });
    return {
      total,
      cut,
      percent: total > 0 ? Math.round((cut / total) * 100) : 0,
    };
  }, [activeGroup, isPartCut]);

  return (
    <div style={containerStyle}>
      {/* ردیف ۱: نوار اصلی تمیز و یک‌ردیفه بدون شلوغی */}
      <div style={toolbarStyle} className="no-print">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={iconBadge}>
            <Scissors size={16} color="#fff" />
          </div>
          <h3 style={{ margin: 0, fontSize: 14.5, fontWeight: 800, color: 'var(--t-text)' }}>
            چیدمان برش ورق (Nesting)
          </h3>
        </div>

        {/* کنترل‌های اصلی در یک ردیف منظم */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {/* منبع قطعات */}
          <div style={segmentedWrapper}>
            <button
              onClick={() => setSource('current')}
              style={{
                ...segmentedBtn,
                background: source === 'current' ? 'var(--t-accent)' : 'transparent',
                color: source === 'current' ? '#fff' : 'var(--t-text-mute)',
              }}
            >
              یونیت فعلی
            </button>
            <button
              onClick={() => setSource('all')}
              style={{
                ...segmentedBtn,
                background: source === 'all' ? 'var(--t-accent)' : 'transparent',
                color: source === 'all' ? '#fff' : 'var(--t-text-mute)',
              }}
            >
              کل سفارشات ({s.orderList.length})
            </button>
            {s.quickEntryParts && s.quickEntryParts.length > 0 && (
              <button
                onClick={() => setSource('quick')}
                style={{
                  ...segmentedBtn,
                  background: source === 'quick' ? 'var(--t-accent)' : 'transparent',
                  color: source === 'quick' ? '#fff' : 'var(--t-text-mute)',
                }}
              >
                ورودی سریع ({s.quickEntryParts.length})
              </button>
            )}
          </div>

          {/* ابعاد ورق خام */}
          <select
            value={sheetSizeKey}
            onChange={(e) => setSheetSizeKey(e.target.value)}
            style={selectInputStyle}
          >
            {Object.entries(STANDARD_SHEETS).map(([k, v]) => (
              <option key={k} value={k}>
                {v.name}
              </option>
            ))}
            <option value="custom">سایز دلخواه ورق (mm)...</option>
          </select>

          {sheetSizeKey === 'custom' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }} dir="ltr">
              <NumericInput
                min={500}
                max={6000}
                step={10}
                value={customSheetW}
                onChange={(val) => setCustomSheetW(val)}
                style={{ ...miniSelectStyle, width: 64, textAlign: 'center' }}
                title="طول ورق (mm)"
              />
              <span style={{ fontSize: 11, color: 'var(--t-text-mute)' }}>×</span>
              <NumericInput
                min={500}
                max={6000}
                step={10}
                value={customSheetH}
                onChange={(val) => setCustomSheetH(val)}
                style={{ ...miniSelectStyle, width: 64, textAlign: 'center' }}
                title="عرض ورق (mm)"
              />
            </div>
          )}

          {/* دکمه ورود سریع جدول */}
          <button
            onClick={() => setShowQuickEntry(!showQuickEntry)}
            style={{
              ...modeToggleBtn,
              background: showQuickEntry ? 'var(--t-accent)' : 'var(--t-bg-deep)',
              color: showQuickEntry ? '#fff' : 'var(--t-text)',
              borderColor: showQuickEntry ? 'var(--t-accent)' : 'var(--t-border-strong)',
            }}
            title="ورود و ویرایش قطعات با کیبورد"
          >
            <Keyboard size={14} />
            <span>ورود سریع</span>
          </button>

          {/* دکمه جمع‌وجور تنظیمات برش، CNC و انبار پرتی */}
          <button
            type="button"
            onClick={() => setShowCutSettings((v) => !v)}
            style={{
              ...modeToggleBtn,
              background: showCutSettings ? 'var(--t-accent)' : 'var(--t-bg-deep)',
              color: showCutSettings ? '#fff' : 'var(--t-text)',
              borderColor: showCutSettings ? 'var(--t-accent)' : 'var(--t-border-strong)',
            }}
            title="تیغ اره، حاشیه دوربری، کسر PVC، انبار پرتی و پیشنهاد CNC"
          >
            <SlidersHorizontal size={14} />
            <span>تنظیمات برش</span>
          </button>

          {/* دکمه خروجی صنعتی (DXF و اکسل) */}
          <button
            type="button"
            onClick={() => {
              setExportModalTab('dxf');
              setIsExportModalOpen(true);
            }}
            style={{
              ...printBtnStyle,
              background: 'var(--t-accent)',
              color: '#fff',
              border: 'none',
              fontWeight: 800,
            }}
            title="خروجی فایل‌های DXF CNC و اکسل"
          >
            <Download size={14} />
            <span>خروجی DXF و اکسل</span>
          </button>

          {/* پرینت و گزارش PDF سبک SmartCUT */}
          <button
            type="button"
            onClick={() => {
              setExportModalTab('print');
              setIsExportModalOpen(true);
            }}
            style={{
              ...modeToggleBtn,
              background: 'var(--t-bg-deep)',
              color: 'var(--t-text)',
              borderColor: 'var(--t-border-strong)',
            }}
            title="پیش‌نمایش و چاپ A4 / ذخیره PDF تمام ورق‌ها و مراحل تولید"
          >
            <Printer size={14} />
            <span>چاپ PDF / A4</span>
          </button>
        </div>
      </div>

      {/* بخش بازشونده تنظیمات تخصصی برش (بسته به‌صورت پیش‌فرض تا صفحه خلوت بماند) */}
      {showCutSettings && (
        <div style={subToolbarStyle} className="no-print">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', width: '100%', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setShowInventoryPanel(!showInventoryPanel)}
                style={{
                  ...modeToggleBtn,
                  padding: '4px 10px',
                  background: showInventoryPanel ? 'var(--t-warning)' : 'var(--t-bg-panel)',
                  color: showInventoryPanel ? '#fff' : 'var(--t-warning)',
                  borderColor: 'var(--t-warning)',
                }}
              >
                <Archive size={13} />
                <span>انبار پرتی‌ها ({activeOffcuts.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setShowErpStockPanel(true)}
                style={{
                  ...modeToggleBtn,
                  padding: '4px 10px',
                  background: 'var(--t-bg-panel)',
                  color: '#22d3ee',
                  borderColor: 'rgba(34,211,238,0.5)',
                }}
                title="ورق‌های واقعی انبار کاردو (ERP) را به استخر نستینگ اضافه کن"
              >
                <Warehouse size={13} />
                <span>ورق از کاردو ERP</span>
              </button>

              <button
                type="button"
                onClick={() => setShowCncSuggestions(!showCncSuggestions)}
                style={{
                  ...modeToggleBtn,
                  padding: '4px 10px',
                  background: showCncSuggestions ? 'var(--t-accent)' : 'var(--t-bg-panel)',
                  color: showCncSuggestions ? '#fff' : 'var(--t-accent)',
                  borderColor: 'var(--t-accent)',
                }}
              >
                <Cpu size={13} />
                <span>پیشنهاد CNC</span>
              </button>

              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, cursor: 'pointer', color: 'var(--t-text)', fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={deductPvc}
                  onChange={(e) => setDeductPvc(e.target.checked)}
                  style={{ accentColor: 'var(--t-accent)', cursor: 'pointer' }}
                />
                <span>کسر نوار PVC</span>
                {deductPvc && (
                  <select
                    value={pvcThickness}
                    onChange={(e) => setPvcThickness(Number(e.target.value))}
                    style={miniSelectStyle}
                  >
                    <option value={1}>۱mm</option>
                    <option value={2}>۲mm</option>
                  </select>
                )}
              </label>

              <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5 }}>
                <span style={{ color: 'var(--t-text-mute)' }}>تیغ:</span>
                <select value={kerf} onChange={(e) => setKerf(+e.target.value)} style={miniSelectStyle}>
                  {[2, 3, 3.2, 4, 4.5, 5].map((k) => (
                    <option key={k} value={k}>{k} mm</option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5 }}>
                <span style={{ color: 'var(--t-text-mute)' }}>Trim:</span>
                <select value={trim} onChange={(e) => setTrim(+e.target.value)} style={miniSelectStyle}>
                  {[0, 5, 10, 15, 20].map((t) => (
                    <option key={t} value={t}>{t} mm</option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5 }}>
                <span style={{ color: 'var(--t-text-mute)' }}>رگه چوب:</span>
                <select value={rotationMode} onChange={(e) => setRotationMode(e.target.value)} style={miniSelectStyle}>
                  <option value="smart">هوشمند (بر اساس متریال)</option>
                  <option value="free">چرخش آزاد ۹۰°</option>
                  <option value="lock">قفل رگه</option>
                </select>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5, cursor: 'pointer', color: 'var(--t-text-soft2)' }}>
                <input
                  type="checkbox"
                  checked={showOffcuts}
                  onChange={(e) => setShowOffcuts(e.target.checked)}
                  style={{ accentColor: 'var(--t-warning)', cursor: 'pointer' }}
                />
                <span>نمایش تکه‌پرتی</span>
              </label>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                onClick={() => downloadNestingFullCSV(multiResult, 'Kardo_AI', multiCsvAccessors)}
                style={{ ...modeToggleBtn, padding: '4px 10px', background: '#059669', color: '#fff', borderColor: '#10b981' }}
              >
                <FileSpreadsheet size={13} />
                <span>اکسل کل پروژه</span>
              </button>
              <button
                type="button"
                onClick={() => downloadAllSheetsDXF(multiResult.groups, 'Kardo_AI')}
                style={{ ...modeToggleBtn, padding: '4px 10px', background: 'var(--t-bg-panel)', color: 'var(--t-accent)', borderColor: 'var(--t-accent)' }}
              >
                <Cpu size={13} />
                <span>DXF کل پروژه</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetCutOpen(true)}
                style={{ ...modeToggleBtn, padding: '4px 9px', background: 'transparent', color: 'var(--t-text-mute)' }}
              >
                <RotateCcw size={12} />
                <span>ریست برش</span>
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', paddingTop: 6, marginTop: 6, borderTop: '1px solid var(--t-border)', width: '100%' }}>
            <span style={{ fontSize: 11, color: 'var(--t-text-mute)', fontWeight: 600 }}>راهنمای رنگ ایستگاه‌ها:</span>
            <div style={legendItem}><span style={{ ...colorDot, background: STATION_COLORS.pvc }} /><span>نوار PVC</span></div>
            <div style={legendItem}><span style={{ ...colorDot, background: STATION_COLORS.cnc }} /><span>CNC</span></div>
            <div style={legendItem}><span style={{ ...colorDot, background: STATION_COLORS.miter }} /><span>فارسی‌بر ۴۵°</span></div>
            <div style={legendItem}><span style={{ ...colorDot, background: STATION_COLORS.qc }} /><span>مونتاژ</span></div>
            <div style={legendItem}><span style={{ ...colorDot, background: 'var(--t-danger)' }} /><span>بریده شده</span></div>
          </div>
        </div>
      )}

      {/* پنل پیشنهاد CNC (در صورت فعال‌شدن از تنظیمات) */}
      {showCutSettings && showCncSuggestions && (
        <div style={{ padding: '0 20px' }} className="no-print">
          <CncSuggestionsPanel
            parts={allRawParts}
            sheetWidth={sheetDef.width}
            sheetHeight={sheetDef.height}
            kerf={kerf}
            trim={trim}
          />
        </div>
      )}

      {/* بخش ورود سریع قطعات تایپیست */}
      {showQuickEntry && (
        <div style={{ padding: '12px 20px', background: 'var(--t-bg-deep)', borderBottom: '1px solid var(--t-border)' }}>
          <QuickEntryGrid
            onDirectNesting={(parts) => {
              s.setQuickEntryParts(parts);
              setSource('quick');
              setShowQuickEntry(false);
            }}
            onSubmitParts={(parts) => {
              s.setQuickEntryParts(parts);
              s.addQuickEntryPartsToOrder(parts);
              setSource('all');
              setShowQuickEntry(false);
            }}
          />
        </div>
      )}

      {/* پنل مدیریت انبار پرتی‌های مفید */}
      {showInventoryPanel && (
        <div style={{ padding: '12px 20px', background: 'var(--t-bg-deep)', borderBottom: '1px solid var(--t-border)' }} className="no-print">
          <OffcutInventoryPanel
            key={inventoryVersion}
            materials={mergedCatalog}
            onActiveOffcutsChange={setActiveOffcuts}
          />
        </div>
      )}

      {/* پنل ورق‌های انبار کاردو (ERP) */}
      {showErpStockPanel && (
        <KardoSheetStockPanel
          onClose={() => setShowErpStockPanel(false)}
          onInventoryChanged={() => {
            setInventoryVersion((v) => v + 1);
            setActiveOffcuts(getInventoryOffcuts());
          }}
        />
      )}

      {offcutNotice && (
        <div
          className="no-print"
          style={{
            padding: '8px 20px',
            background: 'rgba(22, 163, 74, 0.14)',
            borderBottom: '1px solid rgba(22, 163, 74, 0.35)',
            color: 'var(--t-success)',
            fontSize: 12,
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <CheckCircle2 size={15} />
            <span>{offcutNotice}</span>
          </span>
          {lastSettledOffcuts.length > 0 && (
            <button
              type="button"
              onClick={() => printOffcutLabels(lastSettledOffcuts, { materialsCatalog: mergedCatalog })}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '4px 10px',
                borderRadius: 6,
                border: '1px solid var(--t-warning)',
                background: 'var(--t-warning)',
                color: '#fff',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Printer size={12} />
              <span>چاپ لیبل ۵×۵ تیکه‌های جدید ({lastSettledOffcuts.length})</span>
            </button>
          )}
        </div>
      )}

      {/* ردیف ۲: تب متریال‌ها + خلاصه آمار فشرده + دسترسی سریع انبار تیکه‌ها */}
      <div style={materialsTabBar} className="no-print">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--t-text-mute)', display: 'flex', alignItems: 'center', gap: 5 }}>
            <Layers size={14} />
            <span>جنس ورق:</span>
          </span>

          {multiResult.groups.map((group) => {
            const isActive = group.materialId === activeGroup?.materialId;
            return (
              <button
                key={group.materialId}
                type="button"
                onClick={() => {
                  setActiveMaterialId(group.materialId);
                  setActiveSheetIndex(0);
                }}
                style={{
                  ...materialTabBtn,
                  background: isActive ? 'var(--t-accent)' : 'var(--t-border)',
                  color: isActive ? '#fff' : 'var(--t-text-soft2)',
                  borderColor: isActive ? 'var(--t-accent-light)' : 'var(--t-border-strong)',
                }}
              >
                <span>{group.label}</span>
                <span
                  style={{
                    background: isActive ? 'rgba(255,255,255,0.2)' : 'var(--t-bg-panel)',
                    padding: '2px 7px',
                    borderRadius: 999,
                    fontSize: 11,
                    fontWeight: 800,
                  }}
                >
                  {group.totalSheets} ورق {group.totalUsedOffcuts > 0 ? `(${group.totalUsedOffcuts} تیکه انبار)` : ''}
                </span>
              </button>
            );
          })}
        </div>

        {/* آمار یک‌خطی کل متریال فعال + دکمه تسویه انبار تیکه‌ها */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setShowInventoryPanel((v) => !v)}
            style={{
              ...modeToggleBtn,
              padding: '4px 10px',
              background: showInventoryPanel ? 'var(--t-warning)' : 'var(--t-bg-deep)',
              color: showInventoryPanel ? '#fff' : 'var(--t-warning)',
              borderColor: 'var(--t-warning)',
            }}
            title="مشاهده و مدیریت تیکه‌های مفید انبار (Offcuts)"
          >
            <Archive size={13} />
            <span>انبار تیکه ({activeOffcuts.length})</span>
          </button>

          {activeGroup && (multiResult.grandTotalOffcutsUsed > 0 || (multiResult.grandTotalNewOffcuts || 0) > 0) && (
            <button
              type="button"
              onClick={handleSettleOffcuts}
              style={{
                ...modeToggleBtn,
                padding: '4px 10px',
                background: 'rgba(22, 163, 74, 0.14)',
                color: 'var(--t-success)',
                borderColor: 'var(--t-success)',
              }}
              title="کسر تیکه‌های مصرف‌شده از انبار و ثبت خودکار تیکه‌های R1..Rk جدید حاصل از این برش"
            >
              <CheckCircle2 size={13} />
              <span>
                تسویه انبار ({multiResult.grandTotalOffcutsUsed || 0} کسر / +{multiResult.grandTotalNewOffcuts || 0} R)
              </span>
            </button>
          )}

          {activeGroup && (
            <>
              <span style={{ color: 'var(--t-text-mute)' }}>
                کل پروژه: <strong style={{ color: 'var(--t-accent)' }}>{multiResult.grandTotalSheets} ورق نو</strong>
                {multiResult.grandTotalOffcutsUsed > 0 && ` + ${multiResult.grandTotalOffcutsUsed} تیکه انبار`}
              </span>
              <span style={{ color: 'var(--t-success)', fontWeight: 800 }}>
                راندمان: %{activeGroup.overallEfficiency}
              </span>
              <span style={{ color: 'var(--t-text)' }}>
                <strong>{activeGroup.partsCount}</strong> قطعه • <strong>{activeGroup.totalUsedAreaM2}</strong> m²
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: currentGroupCutStats.percent === 100 ? 'var(--t-success)' : 'var(--t-text-mute)' }}>
                <CheckCircle2 size={14} />
                برش: <strong>{currentGroupCutStats.cut}/{currentGroupCutStats.total}</strong>
              </span>
            </>
          )}
        </div>
      </div>

      {/* نمایش تب‌بندی شده ورق‌ها با نسبت واقعی ۲:۱ و پنل لیست قطعات */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '14px 20px' }}>
        {!activeGroup || activeGroup.sheets.length === 0 ? (
          <div style={emptyBoxStyle}>
            <Scissors size={44} color="var(--t-text-faint)" style={{ marginBottom: 12 }} />
            <p style={{ margin: '0 0 6px', fontWeight: 600 }}>هیچ قطعه‌ای برای این متریال یافت نشد.</p>
            <span style={{ fontSize: 13, color: 'var(--t-text-faint)' }}>
              از نوار بالا جنس دیگری انتخاب کنید یا با کلیک روی «ورود سریع تایپیست» قطعات جدید وارد نمایید.
            </span>
          </div>
        ) : (
          <TabbedSheetsView
            sheets={activeGroup.sheets}
            cutParts={s.cutPartsStatus}
            cutPartsStatus={s.cutPartsStatus}
            materialId={activeGroup.materialId}
            activeSheetIndex={safeSheetIndex}
            onActiveSheetChange={setActiveSheetIndex}
            onPartClick={(part, idx, totalCount) => {
              setSelectedPartQuickAction({
                part,
                sIdx: safeSheetIndex,
                pIdx: idx,
                totalInSheet: totalCount,
              });
            }}
            onSaveOffcut={(offcut) => {
              saveOffcutToInventory(offcut, activeGroup.materialId);
              setInventoryVersion((v) => v + 1);
            }}
            onPrintSheetLabels={(sheet) => handleBatchPrintSheet(sheet, safeSheetIndex)}
            onPrintOffcutLabels={(offcuts) =>
              printOffcutLabels(offcuts, { materialsCatalog: mergedCatalog })
            }
            onExportSheetDxf={(sheet) =>
              downloadSingleSheetDXF(
                sheet,
                activeGroup?.label || activeGroup?.materialId || 'MDF',
                'Kardo_AI'
              )
            }
            onExportSheetExcel={(sheet) =>
              downloadSheetCSV(
                sheet,
                activeGroup?.label || activeGroup?.materialId || 'MDF',
                'Kardo_AI',
                {
                  getWorkflow: (part, sIdx, instIdx) => {
                    const resolvedIdx = typeof instIdx === 'number' ? instIdx : Math.max(0, (sheet.parts || []).indexOf(part));
                    const resolvedSheetIdx = typeof sIdx === 'number' ? sIdx : safeSheetIndex;
                    return getPartWorkflow(part, resolvedSheetIdx, resolvedIdx, activeGroup?.materialId);
                  },
                  isPartCut: (part, sIdx, instIdx) => {
                    const resolvedIdx = typeof instIdx === 'number' ? instIdx : Math.max(0, (sheet.parts || []).indexOf(part));
                    const resolvedSheetIdx = typeof sIdx === 'number' ? sIdx : safeSheetIndex;
                    return isPartCut(part, resolvedSheetIdx, resolvedIdx, activeGroup?.materialId);
                  },
                }
              )
            }
          />
        )}
      </div>

      {/* پنجره اکشن سریع اپراتور هنگام کلیک روی قطعه */}
      {selectedPartQuickAction && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9000,
            background: 'rgba(0, 0, 0, 0.6)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
          onClick={() => setSelectedPartQuickAction(null)}
          dir="rtl"
        >
          <div
            style={{
              width: '100%',
              maxWidth: 440,
              background: 'var(--t-bg-panel)',
              border: '1px solid var(--t-border-strong)',
              borderRadius: 16,
              padding: 20,
              boxShadow: '0 20px 40px rgba(0,0,0,0.7)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div>
                <h4 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: 'var(--t-text)' }}>
                  {selectedPartQuickAction.part.name}
                </h4>
                <span style={{ fontSize: 12, color: 'var(--t-text-mute)' }}>
                  ابعاد برش: {selectedPartQuickAction.part.width} × {selectedPartQuickAction.part.height} mm
                  {selectedPartQuickAction.part.edgeDeducted && (
                    <span style={{ color: 'var(--t-accent-light)', marginRight: 6 }}>
                      (ابعاد نهایی: {selectedPartQuickAction.part.finishedWidth} × {selectedPartQuickAction.part.finishedHeight})
                    </span>
                  )}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPartQuickAction(null)}
                style={{ background: 'transparent', border: 'none', color: 'var(--t-text-mute)', fontSize: 18, cursor: 'pointer' }}
              >
                ×
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button
                type="button"
                onClick={() =>
                  handleInstantPrintAndCut(
                    selectedPartQuickAction.part,
                    selectedPartQuickAction.sIdx,
                    selectedPartQuickAction.pIdx,
                    selectedPartQuickAction.totalInSheet
                  )
                }
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  padding: '12px 16px',
                  background: 'var(--t-accent)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 10,
                  fontSize: 14,
                  fontWeight: 800,
                  cursor: 'pointer',
                  boxShadow: '0 4px 15px rgba(2, 132, 199, 0.4)',
                }}
              >
                <Printer size={18} />
                <span>چاپ آنی لیبل ۵×۵ و علامت برش</span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  handleToggleCut(
                    selectedPartQuickAction.part,
                    selectedPartQuickAction.sIdx,
                    selectedPartQuickAction.pIdx,
                    e
                  );
                  setSelectedPartQuickAction(null);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  padding: '10px 16px',
                  background: 'var(--t-border)',
                  color: 'var(--t-text-soft2)',
                  border: '1px solid var(--t-border-strong)',
                  borderRadius: 10,
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {isPartCut(
                  selectedPartQuickAction.part,
                  selectedPartQuickAction.sIdx,
                  selectedPartQuickAction.pIdx
                ) ? (
                  <>
                    <RotateCcw size={15} color="var(--t-danger-light)" />
                    <span>برگشت به حالت «بریده نشده»</span>
                  </>
                ) : (
                  <>
                    <CheckSquare size={15} color="var(--t-success-light)" />
                    <span>فقط علامت‌گذاری به عنوان «بریده شد»</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() =>
                  handleOpenWorkflowModal(
                    selectedPartQuickAction.part,
                    selectedPartQuickAction.sIdx,
                    selectedPartQuickAction.pIdx,
                    selectedPartQuickAction.totalInSheet
                  )
                }
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  padding: '10px 16px',
                  background: 'var(--t-bg-row2)',
                  color: 'var(--t-accent-light)',
                  border: '1px dashed var(--t-accent)',
                  borderRadius: 10,
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <Workflow size={15} />
                <span>مشاهده و ویرایش مراحل کارگاهی (Workflow)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* مودال جامع مدیریت مراحل کارگاهی قطعه */}
      {activePartForModal && (
        <PartWorkflowModal
          key={activePartForModal.key}
          part={activePartForModal.part}
          savedWorkflow={activePartForModal.workflow}
          orderName={s.mode === 'cabinet' ? 'پروژه کابینت ۳D' : 'سفارش درب CNC'}
          partIndex={activePartForModal.index}
          totalParts={activePartForModal.total}
          onSave={(partId, workflow) => {
            s.setPartWorkflow(partId, workflow);
          }}
          onApplyToSimilar={(partName, workflow) => {
            s.applyWorkflowToSimilar(partName, workflow);
          }}
          onMarkCut={(partId, isCut) => {
            s.markPartCut(partId, isCut);
          }}
          onClose={() => setActivePartForModal(null)}
        />
      )}

      {/* مدال تأیید ریست وضعیت برش (غیرمسدودکننده) */}
      {confirmResetCutOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9100,
            background: 'rgba(0, 0, 0, 0.6)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
          onClick={() => setConfirmResetCutOpen(false)}
          dir="rtl"
          role="dialog"
          aria-modal="true"
        >
          <div
            style={{
              width: '100%',
              maxWidth: 380,
              background: 'var(--t-bg-panel)',
              border: '1px solid var(--t-border-strong)',
              borderRadius: 14,
              padding: 18,
              boxShadow: '0 20px 40px rgba(0,0,0,0.6)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h4 style={{ margin: '0 0 8px', fontSize: 15, fontWeight: 800, color: 'var(--t-text)' }}>
              ریست وضعیت برش
            </h4>
            <p style={{ margin: '0 0 16px', fontSize: 12.5, lineHeight: 1.7, color: 'var(--t-text-mute)' }}>
              آیا از ریست وضعیت برش این متریال اطمینان دارید؟
            </p>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                onClick={() => setConfirmResetCutOpen(false)}
                style={{
                  padding: '7px 14px',
                  borderRadius: 8,
                  border: '1px solid var(--t-border-strong)',
                  background: 'var(--t-bg-deep)',
                  color: 'var(--t-text-soft)',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={() => {
                  s.resetSheetCutStatus();
                  setConfirmResetCutOpen(false);
                }}
                style={{
                  padding: '7px 14px',
                  borderRadius: 8,
                  border: 'none',
                  background: 'var(--t-danger)',
                  color: '#fff',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                بله، ریست شود
              </button>
            </div>
          </div>
        </div>
      )}

      {/* مدال جامع چاپ PDF، خروجی DXF و اکسل */}
      {isExportModalOpen && (
        <NestingExportModal
          key={exportModalTab}
          isOpen={isExportModalOpen}
          initialTab={exportModalTab}
          onClose={() => setIsExportModalOpen(false)}
          multiResult={multiResult}
          activeGroup={activeGroup}
          activeSheet={currentActiveSheet}
          orderList={s.orderList}
          catalogs={s.catalogs}
          getWorkflow={multiCsvAccessors.getWorkflow}
          isPartCut={multiCsvAccessors.isPartCut}
        />
      )}
    </div>
  );
}

const containerStyle = {
  width: '100%',
  height: '100%',
  background: 'var(--t-bg-deep)',
  color: 'var(--t-text)',
  display: 'flex',
  flexDirection: 'column',
  direction: 'rtl',
  fontFamily: 'inherit',
  overflow: 'hidden',
};

const toolbarStyle = {
  padding: '10px 20px',
  background: 'var(--t-bg-row)',
  borderBottom: '1px solid var(--t-border)',
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: 10,
};

const iconBadge = {
  width: 32,
  height: 32,
  borderRadius: 8,
  background: 'var(--t-accent)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
};

const materialsTabBar = {
  padding: '8px 20px',
  background: 'var(--t-bg-deep)',
  borderBottom: '1px solid var(--t-border)',
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: 12,
};

const materialTabBtn = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '6px 14px',
  borderRadius: 10,
  fontSize: 12,
  fontWeight: 700,
  border: '1px solid var(--t-border-strong)',
  cursor: 'pointer',
  transition: 'all 0.15s ease',
};

const subToolbarStyle = {
  padding: '8px 20px',
  background: 'var(--t-bg-deep)',
  borderBottom: '1px solid var(--t-bg-row2)',
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: 12,
};

const legendItem = {
  display: 'flex',
  alignItems: 'center',
  gap: 5,
  fontSize: 11,
  color: 'var(--t-text-soft2)',
};

const colorDot = {
  width: 10,
  height: 10,
  borderRadius: 3,
  display: 'inline-block',
};

const segmentedWrapper = {
  display: 'flex',
  background: 'var(--t-border)',
  padding: 2,
  borderRadius: 8,
  border: '1px solid var(--t-border-strong)',
};

const segmentedBtn = {
  padding: '5px 12px',
  borderRadius: 6,
  border: 'none',
  fontSize: 12,
  fontWeight: 600,
  cursor: 'pointer',
  transition: 'all 0.15s ease',
};

const modeToggleBtn = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  padding: '6px 14px',
  borderRadius: 8,
  border: '1px solid var(--t-border-strong)',
  fontSize: 12,
  fontWeight: 700,
  cursor: 'pointer',
};

const selectInputStyle = {
  background: 'var(--t-border)',
  color: 'var(--t-text)',
  border: '1px solid var(--t-border-strong)',
  borderRadius: 8,
  padding: '6px 12px',
  fontSize: 12,
  outline: 'none',
  cursor: 'pointer',
};

const miniSelectStyle = {
  background: 'var(--t-border)',
  color: 'var(--t-accent-light)',
  border: '1px solid var(--t-border-strong)',
  borderRadius: 6,
  padding: '2px 8px',
  fontSize: 11,
  fontWeight: 'bold',
  outline: 'none',
  cursor: 'pointer',
};

const printBtnStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  padding: '6px 14px',
  borderRadius: 8,
  background: '#0d9488',
  color: '#fff',
  fontSize: 12,
  fontWeight: 700,
  border: 'none',
  cursor: 'pointer',
};

const emptyBoxStyle = {
  padding: '60px 20px',
  textAlign: 'center',
  color: 'var(--t-text-mute)',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
};
