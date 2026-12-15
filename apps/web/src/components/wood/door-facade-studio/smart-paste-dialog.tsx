'use client';

import React, { useMemo, useState } from 'react';
import { ClipboardPaste, Check, AlertCircle, X } from 'lucide-react';
import type { StudioRow } from '@warehouse-os/wood-engine';
import {
  faToEn,
  formatMmForUnit,
  parseShorthandRowInput,
  type StudioDisplayUnit,
} from './shorthand-parser';

export interface SmartPasteParsedLine {
  lineNumber: number;
  raw: string;
  row?: StudioRow;
  summaryFa?: string;
  errorFa?: string;
}

const HEADER_HINT_REGEX = /^(?:width|height|qty|عرض|ارتفاع|تعداد|عنوان|label)/i;

/**
 * Parses multi-line TSV/CSV/space-delimited paste into previewable StudioRows.
 */
export function parseSmartPasteText(
  text: string,
  displayUnit: StudioDisplayUnit,
  defaultThicknessMm?: number,
): SmartPasteParsedLine[] {
  const lines = String(text ?? '')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);

  const results: SmartPasteParsedLine[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i]!;
    const normalized = faToEn(raw);
    // Skip spreadsheet header row if line 0 starts with text headers
    if (i === 0 && HEADER_HINT_REGEX.test(normalized) && !/\d/.test(normalized)) {
      continue;
    }

    // Convert TSV / CSV separators into whitespace-delimited shorthand tokens
    const flattened = normalized.replace(/[\t,;]+/g, ' ').replace(/\s+/g, ' ').trim();
    const res = parseShorthandRowInput(flattened, displayUnit, {
      rowOrder: results.length,
      ...(typeof defaultThicknessMm === 'number' ? { defaultThicknessMm } : {}),
    });
    if (res.ok) {
      results.push({
        lineNumber: i + 1,
        raw,
        row: res.row,
        summaryFa: res.summaryFa,
      });
    } else {
      results.push({
        lineNumber: i + 1,
        raw,
        errorFa: res.errorFa,
      });
    }
  }
  return results;
}

export interface SmartPasteDialogProps {
  open: boolean;
  displayUnit: StudioDisplayUnit;
  defaultThicknessMm?: number;
  onClose: () => void;
  onInsertRows: (rows: StudioRow[]) => void;
}

export function SmartPasteDialog({
  open,
  displayUnit,
  defaultThicknessMm,
  onClose,
  onInsertRows,
}: SmartPasteDialogProps) {
  const [rawText, setRawText] = useState('');

  const parsedLines = useMemo(
    () => parseSmartPasteText(rawText, displayUnit, defaultThicknessMm),
    [rawText, displayUnit, defaultThicknessMm],
  );

  const validRows = useMemo(
    () => parsedLines.map(l => l.row).filter((r): r is StudioRow => Boolean(r)),
    [parsedLines],
  );
  const errorCount = parsedLines.filter(l => Boolean(l.errorFa)).length;

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-label="درج هوشمند از اکسل و لیست متنی"
      dir="rtl"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <ClipboardPaste className="h-4 w-4 text-emerald-400" />
            <span>درج گروهی (Smart Paste از اکسل / CSV / شورت‌هند)</span>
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

        <div className="space-y-3 overflow-y-auto p-4">
          <div className="text-xs text-slate-400">
            واحد فعال:{' '}
            <strong className="text-slate-200">
              {displayUnit === 'cm' ? 'سانتی‌متر (cm)' : 'میلی‌متر (mm)'}
            </strong>{' '}
            · نمونه هر سطر: <code className="rounded bg-slate-800 px-1">400*716*2 چ کمد</code> یا ستون‌های
            اکسل <code className="rounded bg-slate-800 px-1">عرض [Tab] ارتفاع [Tab] تعداد</code>
          </div>

          <textarea
            value={rawText}
            onChange={e => setRawText(e.target.value)}
            rows={5}
            placeholder={`400\t716\t2\tچ\n450*800*1 راست نوار4\n۶۰۰*۹۰۰*۲ کمد دیواری`}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
          />

          {parsedLines.length > 0 && (
            <div className="rounded-lg border border-slate-800 bg-slate-950/70">
              <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2 text-xs">
                <span>
                  پیش‌نمایش ({validRows.length} ردیف معتبر
                  {errorCount > 0 ? ` · ${errorCount} خطا` : ''})
                </span>
              </div>
              <div className="max-h-56 overflow-y-auto">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-900/90 text-[11px] text-slate-400">
                    <tr>
                      <th className="px-2.5 py-1.5">#</th>
                      <th className="px-2.5 py-1.5">عرض</th>
                      <th className="px-2.5 py-1.5">ارتفاع</th>
                      <th className="px-2.5 py-1.5">تعداد</th>
                      <th className="px-2.5 py-1.5">جزئیات / وضعیت</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {parsedLines.map(line => {
                      if (!line.row) {
                        return (
                          <tr key={line.lineNumber} className="bg-rose-950/30 text-rose-300">
                            <td className="px-2.5 py-1.5">{line.lineNumber}</td>
                            <td colSpan={4} className="px-2.5 py-1.5">
                              <span className="inline-flex items-center gap-1">
                                <AlertCircle className="h-3.5 w-3.5" />
                                {line.raw} — {line.errorFa}
                              </span>
                            </td>
                          </tr>
                        );
                      }
                      const sp = line.row.spec as { widthMm?: number; heightMm?: number; hingeSide?: string };
                      return (
                        <tr key={line.lineNumber} className="hover:bg-slate-900/50">
                          <td className="px-2.5 py-1.5 text-slate-400">{line.lineNumber}</td>
                          <td className="px-2.5 py-1.5 font-mono">
                            {formatMmForUnit(sp.widthMm, displayUnit)}
                          </td>
                          <td className="px-2.5 py-1.5 font-mono">
                            {formatMmForUnit(sp.heightMm, displayUnit)}
                          </td>
                          <td className="px-2.5 py-1.5 font-mono">{line.row.quantity}</td>
                          <td className="px-2.5 py-1.5 text-emerald-300">
                            {line.row.label ?? 'درب'}{' '}
                            {sp.hingeSide ? `· لولا ${sp.hingeSide}` : ''}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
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
            disabled={validRows.length === 0}
            onClick={() => {
              if (validRows.length === 0) return;
              onInsertRows(validRows);
              setRawText('');
              onClose();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Check className="h-3.5 w-3.5" />
            <span>افزودن {validRows.length} ردیف</span>
          </button>
        </div>
      </div>
    </div>
  );
}
