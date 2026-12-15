'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  AlertTriangle,
  XCircle,
  CheckCircle2,
  Layers,
  Terminal,
  PanelBottomOpen,
  PanelBottomClose,
} from 'lucide-react';
import { CAD_THEME } from './cad-theme';
import { filterActionableDfmIssues } from './dfm-messages-fa';
import {
  parseShorthandRowInput,
  QUICK_ENTRY_TYPE_OPTIONS,
  type QuickEntryPartType,
} from './shorthand-parser';
import { useStudioStore } from './studio-store';

export interface StudioBottomBarProps {
  onEnterNesting?: () => void;
  storeHook?: typeof useStudioStore;
}

export function StudioBottomBar({
  onEnterNesting,
  storeHook = useStudioStore,
}: StudioBottomBarProps) {
  const {
    draft,
    compiledPlan,
    displayUnit,
    isBottomDrawerOpen,
    setBottomDrawerOpen,
    addRow,
  } = storeHook();

  const [cmdInput, setCmdInput] = useState('');
  const [cmdType, setCmdType] = useState<QuickEntryPartType>('DOOR');
  const [cmdError, setCmdError] = useState<string | null>(null);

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
      className={`flex flex-wrap items-center justify-between gap-2 border-t px-3 py-1.5 text-[11px] ${CAD_THEME.ribbonBg}`}
    >
      {/* Left-to-Right RTL: Command Line + Toggle Table + Summary Metrics */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          data-testid="toggle-bottom-drawer"
          onClick={() => setBottomDrawerOpen(!isBottomDrawerOpen)}
          title={isBottomDrawerOpen ? 'بستن جدول قطعات' : 'باز کردن جدول قطعات'}
          className="inline-flex h-6 items-center gap-1 rounded border border-[#454a54] bg-[#2e3138] px-2 text-[10.5px] font-medium text-[#e5e7eb] hover:bg-[#383c45]"
        >
          {isBottomDrawerOpen ? (
            <PanelBottomClose className="h-3.5 w-3.5 text-[#7dd3fc]" />
          ) : (
            <PanelBottomOpen className="h-3.5 w-3.5 text-[#7dd3fc]" />
          )}
          <span>لیست قطعات ({draft.rows.length})</span>
        </button>

        {/* AutoCAD-style Shorthand Command Prompt + Type Picker */}
        <form onSubmit={handleCommandSubmit} className="flex items-center gap-1">
          <div className="flex items-center gap-1 rounded border border-[#454a54] bg-[#1a1c20] px-1.5 py-0.5">
            <Terminal className="h-3 w-3 text-[#38bdf8]" />
            <span className="font-mono text-[10px] text-[#9ca3af]">CMD:</span>
            <select
              aria-label="نوع قطعه خط فرمان"
              data-testid="cmd-type-select"
              value={cmdType}
              onChange={e => setCmdType(e.target.value as QuickEntryPartType)}
              className="h-5 rounded bg-[#24262b] px-1 text-[10px] font-medium text-[#7dd3fc] focus:outline-none"
            >
              {QUICK_ENTRY_TYPE_OPTIONS.map(opt => (
                <option key={opt.type} value={opt.type} className="bg-[#24262b] text-[#f3f4f6]">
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
              className="h-5 w-28 bg-transparent font-mono text-[11px] text-[#f3f4f6] placeholder:text-[#6b7280] focus:outline-none"
            />
          </div>
          {cmdError && (
            <span className="text-[10px] text-rose-400" title={cmdError}>
              {cmdError}
            </span>
          )}
        </form>

        <span className="text-[#454a54]">|</span>

        <span className="inline-flex items-center gap-1 font-medium text-[#f3f4f6]">
          <Layers className="h-3.5 w-3.5 text-[#38bdf8]" />
          تعداد قطعات: <strong className="font-mono text-[#7dd3fc]">{summary.totalPieces}</strong>
        </span>
        <span className="text-[#454a54]">·</span>
        <span className="text-[#d1d5db]">
          متراژ:{' '}
          <strong className="font-mono text-[#f3f4f6]">{summary.totalAreaM2.toFixed(2)} m²</strong>
        </span>
        <span className="text-[#454a54]">·</span>
        <span
          className={`inline-flex items-center gap-1 ${
            summary.warningsCount > 0 ? 'text-amber-300' : 'text-[#9ca3af]'
          }`}
        >
          <AlertTriangle className="h-3.5 w-3.5" />
          هشدارها: <strong className="font-mono">{summary.warningsCount}</strong>
        </span>
        <span className="text-[#454a54]">·</span>
        <span
          className={`inline-flex items-center gap-1 ${
            summary.blockedCount > 0 ? 'font-semibold text-rose-400' : 'text-emerald-400'
          }`}
        >
          {summary.blockedCount > 0 ? (
            <XCircle className="h-3.5 w-3.5" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5" />
          )}
          خطاها: <strong className="font-mono">{summary.blockedCount}</strong>
        </span>
      </div>

      <button
        type="button"
        disabled={summary.blockedCount > 0 || summary.nestingPartsCount === 0}
        onClick={() => onEnterNesting?.()}
        className="inline-flex h-7 items-center gap-1.5 rounded bg-emerald-600 px-3 text-[11px] font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-[#343841] disabled:text-[#8b929e]"
      >
        <span>ورود به چیدمان</span>
        <ArrowLeft className="h-3.5 w-3.5" />
      </button>
    </footer>
  );
}
