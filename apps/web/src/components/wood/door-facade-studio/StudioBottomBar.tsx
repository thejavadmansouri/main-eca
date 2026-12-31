'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  AlertTriangle,
  XCircle,
  CheckCircle2,
  Layers,
  Printer,
  Terminal,
  PanelBottomOpen,
  PanelBottomClose,
} from 'lucide-react';
import { CAD_THEME } from './cad-theme';
import { CadTip } from './StudioTooltip';
import { filterActionableDfmIssues } from './dfm-messages-fa';
import {
  parseShorthandRowInput,
  QUICK_ENTRY_TYPE_OPTIONS,
  type QuickEntryPartType,
} from './shorthand-parser';
import { StudioOrderSummaryDialog } from './StudioOrderSummaryTable';
import { useStudioStore } from './studio-store';

export interface StudioBottomBarProps {
  showNestingButton?: boolean;
  onEnterNesting?: () => void;
  onOpenConvertOrder?: () => void;
  projectTitle?: string;
  customerName?: string;
  orderCode?: string;
  storeHook?: typeof useStudioStore;
}

export function StudioBottomBar({
  showNestingButton = true,
  onEnterNesting,
  onOpenConvertOrder,
  projectTitle,
  customerName,
  orderCode,
  storeHook = useStudioStore,
}: StudioBottomBarProps) {
  const {
    draft,
    activeRowId,
    compiledPlan,
    displayUnit,
    isBottomDrawerOpen,
    setBottomDrawerOpen,
    focusPartForEditing,
    addRow,
  } = storeHook();

  const [cmdInput, setCmdInput] = useState('');
  const [cmdType, setCmdType] = useState<QuickEntryPartType>('DOOR');
  const [cmdError, setCmdError] = useState<string | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);

  const openDfmCenter = () => {
    const targetRowId = activeRowId ?? draft.rows[0]?.studioRowId ?? '';
    focusPartForEditing({ rowId: targetRowId, tab: 'dfm_revisions' });
  };

  const summary = useMemo(() => {
    let totalPieces = 0;
    let totalAreaM2 = 0;

    for (const item of compiledPlan.bomItems) {
      totalPieces += item.quantity;
      const w = item.finishedDims.widthMm;
      const h = item.finishedDims.heightMm;
      totalAreaM2 += ((w * h) / 1_000_000) * item.quantity;
    }

    const actionableIssues = filterActionableDfmIssues(
      compiledPlan.dfm.issues,
      draft.rows.length,
    );
    const warningsCount = actionableIssues.filter(i => i.severity === 'WARNING').length;
    const blockedCount = actionableIssues.filter(i => i.severity === 'BLOCKED').length;

    return {
      totalPieces,
      totalAreaM2: Math.round((totalAreaM2 + Number.EPSILON) * 100) / 100,
      warningsCount,
      blockedCount,
      nestingPartsCount: compiledPlan.nestingParts.length,
    };
  }, [compiledPlan, draft.rows.length]);

  const handleCommandSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cmdInput.trim()) return;
    const res = parseShorthandRowInput(cmdInput, displayUnit, {
      rowOrder: draft.rows.length,
      defaultThicknessMm: draft.projectDefaults?.thicknessMm,
      partType: cmdType,
    });
    if (!res.ok) {
      setCmdError(res.errorFa);
      return;
    }
    setCmdError(null);
    if (!isBottomDrawerOpen) {
      setBottomDrawerOpen(true);
    }
    addRow(res.row);
    setCmdInput('');
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('kardo:focus-row-qty', { detail: { rowId: res.row.studioRowId } }),
      );
    }
  };

  return (
    <footer
      dir="rtl"
      data-testid="studio-bottom-bar"
      className={`flex min-h-[26px] flex-wrap items-center justify-between gap-2 border-t px-2 py-0.5 text-[9.5px] ${CAD_THEME.ribbonBg}`}
    >
      {/* Right-to-Left Compact Status & Command Strip */}
      <div className="flex flex-wrap items-center gap-1.5">
        <CadTip label={isBottomDrawerOpen ? 'جمع‌کردن جدول قطعات' : 'باز کردن جدول قطعات'} side="top">
          <button
            type="button"
            data-testid="toggle-bottom-drawer"
            onClick={() => setBottomDrawerOpen(!isBottomDrawerOpen)}
            className="inline-flex h-[22px] items-center gap-1 rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1.5 text-[9.5px] font-medium text-[#d9dde4] hover:border-[#4a4d55] hover:bg-[#36383e]"
          >
            {isBottomDrawerOpen ? (
              <PanelBottomClose className="h-3 w-3 text-[#9fa5b0]" />
            ) : (
              <PanelBottomOpen className="h-3 w-3 text-[#9fa5b0]" />
            )}
            <span>لیست قطعات ({draft.rows.length})</span>
          </button>
        </CadTip>

        {/* AutoCAD-style Shorthand Command Prompt + Type Picker */}
        <form onSubmit={handleCommandSubmit} className="flex items-center gap-1">
          <div className="flex h-[22px] items-center gap-1 rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] px-1.5">
            <CadTip label="خط فرمان سریع CAD" side="top">
              <Terminal className="h-3 w-3 text-[#8d939e]" />
            </CadTip>
            <span className="font-mono text-[9px] text-[#8d939e]">CMD:</span>
            <select
              aria-label="نوع قطعه خط فرمان"
              data-testid="cmd-type-select"
              value={cmdType}
              onChange={e => setCmdType(e.target.value as QuickEntryPartType)}
              className="h-4 rounded-[2px] bg-[#28292d] px-1 text-[9.5px] font-medium text-[#e1e3e8] focus:outline-none"
            >
              {QUICK_ENTRY_TYPE_OPTIONS.map(opt => (
                <option key={opt.type} value={opt.type} className="bg-[#212226] text-[#e1e3e8]">
                  {opt.labelFa}
                </option>
              ))}
            </select>
            <input
              type="text"
              dir="ltr"
              aria-label="خط فرمان سریع ابعادی"
              placeholder={
                cmdType === 'COLUMN'
                  ? '300*2400*1'
                  : cmdType === 'CURVE_ARCH'
                    ? '360*350*1'
                    : '400*716*2'
              }
              value={cmdInput}
              onChange={e => {
                setCmdInput(e.target.value);
                if (cmdError) setCmdError(null);
              }}
              className="h-4 w-26 bg-transparent font-mono text-[9.5px] text-[#e1e3e8] placeholder:text-[#6d737f] focus:outline-none"
            />
          </div>
          {cmdError && (
            <span className="text-[9.5px] text-[#dc5b5b]" title={cmdError}>
              {cmdError}
            </span>
          )}
        </form>

        <span className="h-3.5 w-px bg-[#3c3e45]" aria-hidden />

        <span className="inline-flex items-center gap-1 text-[#d9dde4]">
          <Layers className="h-3 w-3 text-[#8d939e]" />
          تعداد قطعات: <strong className="font-mono text-[#e1e3e8]">{summary.totalPieces}</strong>
        </span>
        <span className="text-[#3c3e45]">·</span>
        <span className="text-[#9fa5b0]">
          متراژ:{' '}
          <strong className="font-mono text-[#e1e3e8]">{summary.totalAreaM2.toFixed(2)} m²</strong>
        </span>
        <span className="text-[#3c3e45]">·</span>
        <button
          type="button"
          data-testid="bottom-bar-dfm-warnings-btn"
          onClick={openDfmCenter}
          title="باز کردن مرکز بررسی و رفع هشدارهای DFM"
          className={`inline-flex items-center gap-1 rounded-[2px] px-1 py-px transition hover:bg-[#36383e] ${
            summary.warningsCount > 0 ? 'text-[#d89b38]' : 'text-[#8d939e]'
          }`}
        >
          <AlertTriangle className="h-3 w-3" />
          هشدارها: <strong className="font-mono">{summary.warningsCount}</strong>
        </button>
        <span className="text-[#3c3e45]">·</span>
        <button
          type="button"
          data-testid="bottom-bar-dfm-errors-btn"
          onClick={openDfmCenter}
          title="باز کردن مرکز بررسی و رفع خطاهای DFM"
          className={`inline-flex items-center gap-1 rounded-[2px] px-1 py-px transition hover:bg-[#36383e] ${
            summary.blockedCount > 0 ? 'font-semibold text-[#dc5b5b]' : 'text-[#5bb872]'
          }`}
        >
          {summary.blockedCount > 0 ? (
            <XCircle className="h-3 w-3" />
          ) : (
            <CheckCircle2 className="h-3 w-3" />
          )}
          خطاها: <strong className="font-mono">{summary.blockedCount}</strong>
        </button>
      </div>

      <div className="flex items-center gap-1.5">
        <CadTip label="مشاهده جدول خلاصه سفارش، چاپ و تأیید" side="top">
          <button
            type="button"
            data-testid="studio-open-summary-btn"
            disabled={draft.rows.length === 0}
            onClick={() => setSummaryOpen(true)}
            className="inline-flex h-[22px] items-center gap-1 rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-2 text-[9.5px] font-medium text-[#d9dde4] transition hover:border-[#2f7fe0]/70 hover:bg-[#36383e] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Printer className="h-3 w-3 text-[#7dd3fc]" />
            <span>خلاصه و پرینت</span>
          </button>
        </CadTip>

        {showNestingButton && onEnterNesting && <CadTip label="ارسال قطعات به چیدمان و برش ورق (Nesting)" side="top">
          <button
            type="button"
            disabled={summary.blockedCount > 0 || summary.nestingPartsCount === 0}
            onClick={() => onEnterNesting?.()}
            className="inline-flex h-[22px] items-center gap-1 rounded-[2px] border border-[#2f7fe0] bg-[#1f6fd0] px-2 text-[9.5px] font-medium text-white transition hover:bg-[#2f7fe0] disabled:cursor-not-allowed disabled:border-[#3c3e45] disabled:bg-[#28292d] disabled:text-[#6d737f]"
          >
            <span>ورود به چیدمان</span>
            <ArrowLeft className="h-3 w-3" />
          </button>
        </CadTip>}
      </div>

      <StudioOrderSummaryDialog
        open={summaryOpen}
        onOpenChange={setSummaryOpen}
        draft={draft}
        compiledPlan={compiledPlan}
        displayUnit={displayUnit}
        projectTitle={projectTitle}
        customerName={customerName}
        orderCode={orderCode}
        onProceedNesting={onEnterNesting}
        onProceedConvertOrder={onOpenConvertOrder}
      />
    </footer>
  );
}
