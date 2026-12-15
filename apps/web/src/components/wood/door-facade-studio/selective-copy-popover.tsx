'use client';

import React, { useMemo, useState } from 'react';
import { Copy, Check, X } from 'lucide-react';
import type { StudioRow } from '@warehouse-os/wood-engine';
import type { SelectiveCopyScope } from './studio-store';

export interface SelectiveCopyOptionMeta {
  scope: SelectiveCopyScope;
  labelFa: string;
  descriptionFa: string;
}

export const SELECTIVE_COPY_SCOPES: readonly SelectiveCopyOptionMeta[] = [
  {
    scope: 'FRAME_ONLY',
    labelFa: 'فقط قاب و طرح بوم (Frame / Canvas)',
    descriptionFa: 'ناحیه‌ها، قاب، شیارها و زون‌های بوم بدون تغییر ابعاد یا رنگ',
  },
  {
    scope: 'FINISH_AND_COLOR',
    labelFa: 'پوشش، رنگ و متریال',
    descriptionFa: 'نوع رنگ (پلی‌اورتان/ممبران)، کد RAL، متریال و جهت رگه',
  },
  {
    scope: 'CNC_OPS',
    labelFa: 'عملیات CNC و مسیر تولید',
    descriptionFa: 'تنظیمات عملیات CNC، برش ۴۵ درجه و مسیر کارگاهی',
  },
  {
    scope: 'HARDWARE',
    labelFa: 'لولا، دستگیره و نوار لبه',
    descriptionFa: 'سمت و تعداد لولا، نوع دستگیره و نوارکاری لبه‌ها',
  },
  {
    scope: 'ALL_EXCEPT_DIMS',
    labelFa: 'همه مشخصات به‌جز ابعاد',
    descriptionFa: 'تمامی ویژگی‌ها و بوم، ولی حفظ عرض، ارتفاع و تعداد ردیف مقصد',
  },
  {
    scope: 'ALL',
    labelFa: 'کپی کامل مشخصات',
    descriptionFa: 'کپی کامل spec و آپشن‌ها روی ردیف‌های مقصد',
  },
];

export interface SelectiveCopyPopoverProps {
  open: boolean;
  sourceRow: StudioRow | null;
  allRows: readonly StudioRow[];
  selectedRowIds: readonly string[];
  onClose: () => void;
  onApply: (sourceRowId: string, targetRowIds: string[], scope: SelectiveCopyScope) => void;
}

export function SelectiveCopyPopover({
  open,
  sourceRow,
  allRows,
  selectedRowIds,
  onClose,
  onApply,
}: SelectiveCopyPopoverProps) {
  const [scope, setScope] = useState<SelectiveCopyScope>('FRAME_ONLY');
  const [targetMode, setTargetMode] = useState<'SELECTED' | 'ALL_OTHERS'>(
    selectedRowIds.length > 1 ? 'SELECTED' : 'ALL_OTHERS',
  );

  const targetRowIds = useMemo(() => {
    if (!sourceRow) return [];
    const others = allRows
      .filter(r => r.studioRowId !== sourceRow.studioRowId)
      .map(r => r.studioRowId);
    if (targetMode === 'SELECTED') {
      const selectedOthers = selectedRowIds.filter(id => id !== sourceRow.studioRowId);
      return selectedOthers.length > 0 ? selectedOthers : others;
    }
    return others;
  }, [allRows, selectedRowIds, sourceRow, targetMode]);

  if (!open || !sourceRow) return null;

  return (
    <div
      role="dialog"
      aria-label="کپی انتخابی ویژگی‌های ردیف"
      dir="rtl"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Copy className="h-4 w-4 text-sky-400" />
            <span>کپی انتخابی از «{sourceRow.label ?? sourceRow.studioRowId}»</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 p-4">
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-slate-400">محدوده کپی:</div>
            <div className="grid gap-1.5">
              {SELECTIVE_COPY_SCOPES.map(item => (
                <label
                  key={item.scope}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-xs transition ${
                    scope === item.scope
                      ? 'border-sky-500/80 bg-sky-500/10 text-slate-50'
                      : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <input
                    type="radio"
                    name="selective-copy-scope"
                    value={item.scope}
                    checked={scope === item.scope}
                    onChange={() => setScope(item.scope)}
                    className="mt-0.5 accent-sky-500"
                  />
                  <div>
                    <div className="font-medium">{item.labelFa}</div>
                    <div className="text-[11px] text-slate-400">{item.descriptionFa}</div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 border-t border-slate-800 pt-3">
            <div className="text-xs font-medium text-slate-400">ردیف‌های مقصد:</div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setTargetMode('SELECTED')}
                className={`flex-1 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                  targetMode === 'SELECTED'
                    ? 'border-sky-500 bg-sky-500/15 text-sky-300'
                    : 'border-slate-800 bg-slate-950 text-slate-400'
                }`}
              >
                ردیف‌های انتخاب‌شده (
                {selectedRowIds.filter(id => id !== sourceRow.studioRowId).length})
              </button>
              <button
                type="button"
                onClick={() => setTargetMode('ALL_OTHERS')}
                className={`flex-1 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                  targetMode === 'ALL_OTHERS'
                    ? 'border-sky-500 bg-sky-500/15 text-sky-300'
                    : 'border-slate-800 bg-slate-950 text-slate-400'
                }`}
              >
                همه ردیف‌های دیگر (
                {allRows.filter(r => r.studioRowId !== sourceRow.studioRowId).length})
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-800 px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
          >
            انصراف
          </button>
          <button
            type="button"
            disabled={targetRowIds.length === 0}
            onClick={() => {
              if (targetRowIds.length === 0) return;
              onApply(sourceRow.studioRowId, targetRowIds, scope);
              onClose();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Check className="h-3.5 w-3.5" />
            <span>اعمال روی {targetRowIds.length} ردیف</span>
          </button>
        </div>
      </div>
    </div>
  );
}
