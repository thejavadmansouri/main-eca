'use client';

import React, { useMemo, useState } from 'react';
import type {
  AssemblyGroupSnapshot,
  CanonicalBomItem,
  FinishedPieceSnapshot,
  ManufacturingBlankSnapshot,
} from '@warehouse-os/wood-engine';
import { Layers, Pencil } from 'lucide-react';
import { formatMmForUnit } from './shorthand-parser';
import { useStudioStore } from './studio-store';

interface AggregatedCutlistEntry {
  key: string;
  partName: string;
  materialType: string;
  thicknessMm: number;
  widthMm: number;
  heightMm: number;
  quantity: number;
  finish: string;
  routeText: string;
}

export function StudioBomTableTab(): React.JSX.Element {
  const compiledPlan = useStudioStore(s => s.compiledPlan);
  const activeRowId = useStudioStore(s => s.activeRowId);
  const displayUnit = useStudioStore(s => s.displayUnit);
  const focusPartForEditing = useStudioStore(s => s.focusPartForEditing);
  const [scope, setScope] = useState<'all' | 'active_row'>('all');

  const items: CanonicalBomItem[] = useMemo(() => {
    if (scope === 'active_row' && activeRowId) {
      return compiledPlan.bomItems.filter(b => b.studioRowId === activeRowId);
    }
    return compiledPlan.bomItems;
  }, [compiledPlan.bomItems, scope, activeRowId]);

  const mfgSnapshot = compiledPlan.manufacturingSnapshot;

  const filteredBlanks: ManufacturingBlankSnapshot[] = useMemo(() => {
    const all = mfgSnapshot.manufacturingBlanks ?? [];
    if (scope === 'active_row' && activeRowId) {
      return all.filter(b => b.studioRowId === activeRowId);
    }
    return all;
  }, [mfgSnapshot.manufacturingBlanks, scope, activeRowId]);

  const filteredPieces: FinishedPieceSnapshot[] = useMemo(() => {
    const all = mfgSnapshot.finishedPieces ?? [];
    if (scope === 'active_row' && activeRowId) {
      return all.filter(p => p.studioRowId === activeRowId);
    }
    return all;
  }, [mfgSnapshot.finishedPieces, scope, activeRowId]);

  const filteredGroups: AssemblyGroupSnapshot[] = useMemo(() => {
    const all = mfgSnapshot.assemblyGroups ?? [];
    if (scope === 'active_row' && activeRowId) {
      return all.filter(g => g.studioRowId === activeRowId);
    }
    return all;
  }, [mfgSnapshot.assemblyGroups, scope, activeRowId]);

  const consumableItems = useMemo(
    () => items.filter(i => i.bomKind === 'CONSUMABLE'),
    [items],
  );
  const independentAccessoryItems = useMemo(
    () => items.filter(i => i.bomKind === 'INDEPENDENT_PART' || i.bomKind === 'HARDWARE_ACCESSORY'),
    [items],
  );

  const cutlistSummary: AggregatedCutlistEntry[] = useMemo(() => {
    const map = new Map<string, AggregatedCutlistEntry>();
    for (const item of items) {
      if (item.partKind === 'SUB_ASSEMBLY' || !item.sheetNestable || item.materialCostExempt) {
        continue;
      }
      const routeText = item.route.stations.join(' → ');
      const finish = item.finish ?? '—';
      const sig = [
        item.materialId,
        item.thicknessMm,
        item.cutDims.widthMm,
        item.cutDims.heightMm,
        item.grainDirection,
        finish,
        routeText,
      ].join('|');
      const existing = map.get(sig);
      if (existing) {
        existing.quantity += item.quantity;
      } else {
        map.set(sig, {
          key: sig,
          partName: item.partName,
          materialType: item.materialType,
          thicknessMm: item.thicknessMm,
          widthMm: item.cutDims.widthMm,
          heightMm: item.cutDims.heightMm,
          quantity: item.quantity,
          finish,
          routeText,
        });
      }
    }
    return Array.from(map.values());
  }, [items]);

  return (
    <div
      data-testid="studio-bom-table-tab"
      className="flex min-h-0 flex-1 flex-col overflow-auto bg-[#1b1d22] p-2.5 text-[11px]"
    >
      {/* Header & Scope Filter */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Layers className="h-3.5 w-3.5 text-[#38bdf8]" />
          <span className="font-semibold text-[#f3f4f6]">
            جدول BOM تولیدی و مسیر ایستگاه‌ها ({items.length} قلم)
          </span>
        </div>

        <div className="inline-flex rounded border border-[#3a3d45] bg-[#14161b] p-0.5 text-[10.5px]">
          <button
            type="button"
            data-testid="bom-scope-all"
            onClick={() => setScope('all')}
            className={`rounded px-2 py-0.5 transition ${
              scope === 'all' ? 'bg-[#0284c7] text-white' : 'text-[#9ca3af] hover:text-white'
            }`}
          >
            کل سفارش
          </button>
          <button
            type="button"
            data-testid="bom-scope-active"
            onClick={() => setScope('active_row')}
            className={`rounded px-2 py-0.5 transition ${
              scope === 'active_row'
                ? 'bg-[#0284c7] text-white'
                : 'text-[#9ca3af] hover:text-white'
            }`}
          >
            ردیف فعال
          </button>
        </div>
      </div>

      {/* Detailed BOM Table */}
      <div className="overflow-x-auto rounded border border-[#323640] bg-[#21242b]">
        <table className="w-full border-collapse text-right text-[11px]">
          <thead>
            <tr className="border-b border-[#323640] bg-[#282b33] text-[10px] text-[#c4c9d4]">
              <th className="p-2">نام قطعه / کد</th>
              <th className="p-2">نوع / نقش</th>
              <th className="p-2">ابعاد نهایی ({displayUnit})</th>
              <th className="p-2">ابعاد برش ({displayUnit})</th>
              <th className="p-2 text-center">تعداد</th>
              <th className="p-2">متریال / روکش</th>
              <th className="p-2">مسیر ایستگاه‌ها</th>
              <th className="p-2 text-center">عملیات</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#2e323b]">
            {items.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-6 text-center text-[#9ca3af]">
                  هنوز قطعه‌ای برای تولید کامپایل نشده است.
                </td>
              </tr>
            ) : (
              items.map(item => (
                <tr key={item.partId} data-testid={`bom-tab-row-${item.partKey}`} className="hover:bg-[#272a32]">
                  <td className="p-2">
                    <div className="font-medium text-[#f3f4f6]">{item.partName}</div>
                    <div className="font-mono text-[9.5px] text-[#9ca3af]">{item.partKey}</div>
                  </td>
                  <td className="p-2">
                    <div className="flex flex-wrap gap-1">
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[9.5px] ${
                          item.partKind === 'SUB_ASSEMBLY'
                            ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300'
                            : item.materialRole === 'HIDDEN_SUBSTRUCTURE'
                              ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                              : 'border-sky-500/40 bg-sky-500/10 text-sky-300'
                        }`}
                      >
                        {item.partKind === 'SUB_ASSEMBLY' ? 'SUB_ASSEMBLY' : item.materialRole}
                      </span>
                      {item.bomKind && item.bomKind !== 'SHEET_PART' && (
                        <span className="rounded border border-violet-500/40 bg-violet-500/15 px-1 py-0.5 text-[9.5px] text-violet-300">
                          {item.bomKind}
                        </span>
                      )}
                      {item.splitStage && item.splitStage !== 'NONE' && (
                        <span className="rounded border border-teal-500/40 bg-teal-500/15 px-1 py-0.5 text-[9.5px] text-teal-300">
                          {item.splitStage}
                        </span>
                      )}
                      {item.hasMiter45 && (
                        <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1 py-0.5 text-[9.5px] text-amber-300">
                          فارسی
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="p-2 font-mono text-[#d1d5db]">
                    {formatMmForUnit(item.finishedDims.widthMm, displayUnit)} ×{' '}
                    {formatMmForUnit(item.finishedDims.heightMm, displayUnit)}
                  </td>
                  <td className="p-2 font-mono font-semibold text-emerald-300">
                    {formatMmForUnit(item.cutDims.widthMm, displayUnit)} ×{' '}
                    {formatMmForUnit(item.cutDims.heightMm, displayUnit)}
                  </td>
                  <td className="p-2 text-center font-mono text-[#f3f4f6]">{item.quantity}</td>
                  <td className="p-2 text-[#d1d5db]">
                    <div>{item.materialType}</div>
                    {item.finish && (
                      <div className="font-mono text-[9.5px] text-[#9ca3af]">{item.finish}</div>
                    )}
                  </td>
                  <td className="p-2 font-mono text-[10px] text-[#7dd3fc]">
                    {item.route.stations.join(' → ')}
                  </td>
                  <td className="p-2 text-center">
                    {item.partKind !== 'SUB_ASSEMBLY' && (
                      <button
                        type="button"
                        onClick={() =>
                          focusPartForEditing({
                            rowId: item.studioRowId,
                            faceId: item.faceId ?? undefined,
                            tab: item.faceId ? 'face_canvas' : 'column_curve',
                          })
                        }
                        className="inline-flex items-center gap-1 rounded border border-[#38bdf8]/45 bg-[#0284c7]/20 px-1.5 py-0.5 text-[10px] text-[#7dd3fc] hover:bg-[#0284c7]/35"
                      >
                        <Pencil className="h-2.5 w-2.5" />
                        <span>ویرایش</span>
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Aggregated Cutlist Summary */}
      {cutlistSummary.length > 0 && (
        <div
          data-testid="bom-cutlist-summary"
          className="mt-3 rounded border border-[#323640] bg-[#181a20] p-2"
        >
          <div className="mb-1.5 text-[10.5px] font-semibold text-[#c4c9d4]">
            خلاصه تجمیع‌شده برش‌لیست ورق (Cutlist Aggregation — {cutlistSummary.length} گروه برش):
          </div>
          <div className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-3">
            {cutlistSummary.map(entry => (
              <div
                key={entry.key}
                className="flex items-center justify-between gap-2 rounded border border-[#2c303a] bg-[#21242b] px-2 py-1 text-[10px]"
              >
                <div className="min-w-0">
                  <div className="truncate font-medium text-[#e5e7eb]">{entry.partName}</div>
                  <div className="truncate text-[#9ca3af]">
                    {entry.materialType} · {entry.thicknessMm}mm · {entry.finish}
                  </div>
                </div>
                <div className="shrink-0 text-left font-mono">
                  <div className="text-emerald-300">
                    {formatMmForUnit(entry.widthMm, displayUnit)} ×{' '}
                    {formatMmForUnit(entry.heightMm, displayUnit)} {displayUnit}
                  </div>
                  <div className="text-[#7dd3fc]">×{entry.quantity}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3-Layer Manufacturing Enrichments (M3: Blanks, Finished Pieces, Groups, Consumables, Accessories) */}
      {(filteredGroups.length > 0 ||
        filteredBlanks.length > 0 ||
        filteredPieces.length > 0 ||
        consumableItems.length > 0 ||
        independentAccessoryItems.length > 0) && (
        <div
          data-testid="bom-three-layer-summary"
          className="mt-3 space-y-2 rounded border border-[#323640] bg-[#181a20] p-2.5"
        >
          <div className="text-[10.5px] font-semibold text-[#c4c9d4]">
            ساختار ۳ لایه تولیدی (بلانک مادر / قطعات نهایی / گروه‌های مونتاژ / مصرفی‌ها و اکسسوری)
          </div>

          {filteredGroups.length > 0 && (
            <div data-testid="bom-assembly-groups-section" className="space-y-1">
              <div className="text-[10px] font-medium text-amber-300">
                گروه‌های مونتاژ و یکپارچگی ({filteredGroups.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {filteredGroups.map(g => (
                  <div
                    key={`${g.studioRowId ?? 'row'}-${g.assemblyGroupId}`}
                    className="rounded border border-amber-500/35 bg-amber-500/10 px-2 py-1 text-[10px] text-amber-200"
                  >
                    <span className="font-mono font-semibold">{g.assemblyGroupId}</span> ·{' '}
                    <span>{g.integrityMode}</span> · <span>{g.miterTiming}</span> ·{' '}
                    <span className="font-mono">{g.staveIds.length} لت</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {filteredBlanks.length > 0 && (
            <div data-testid="bom-manufacturing-blanks-section" className="space-y-1">
              <div className="text-[10px] font-medium text-emerald-300">
                بلانک‌های برش ورق / مادر ({filteredBlanks.length})
              </div>
              <div className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-3">
                {filteredBlanks.map(b => (
                  <div
                    key={b.blankId}
                    className="rounded border border-[#2c303a] bg-[#21242b] px-2 py-1 text-[10px]"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono font-semibold text-[#e5e7eb]">{b.blankId}</span>
                      {b.isMonolithic && (
                        <span className="rounded bg-emerald-500/20 px-1 text-[9px] text-emerald-300">
                          MONOLITHIC
                        </span>
                      )}
                    </div>
                    <div className="text-[#9ca3af]">
                      {b.splitStage !== 'NONE' ? `جداسازی: ${b.splitStage}` : 'تک‌مرحله‌ای'} ·{' '}
                      <span dir="ltr" className="font-mono">
                        {formatMmForUnit(b.cutDims.widthMm, displayUnit)}×
                        {formatMmForUnit(b.cutDims.heightMm, displayUnit)} {displayUnit}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {filteredPieces.length > 0 && (
            <div data-testid="bom-finished-pieces-section" className="space-y-1">
              <div className="text-[10px] font-medium text-sky-300">
                قطعات نهایی پس از برش/جداسازی ({filteredPieces.length})
              </div>
              <div className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-3">
                {filteredPieces.map(p => (
                  <div
                    key={p.pieceId}
                    className="rounded border border-[#2c303a] bg-[#21242b] px-2 py-1 text-[10px]"
                  >
                    <div className="font-mono font-medium text-[#e5e7eb]">{p.staveId}</div>
                    <div className="text-[#9ca3af]">
                      والد: <span className="font-mono text-sky-300">{p.parentBlankId}</span> ·{' '}
                      <span>{p.splitStage}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {consumableItems.length > 0 && (
            <div data-testid="bom-consumables-section" className="space-y-1">
              <div className="text-[10px] font-medium text-teal-300">
                اقلام مصرفی متری (لاینر نوری / نوار استیل — {consumableItems.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {consumableItems.map(c => (
                  <div
                    key={c.partId}
                    className="rounded border border-teal-500/35 bg-teal-500/10 px-2 py-1 text-[10px] text-teal-200"
                  >
                    {c.partName} ·{' '}
                    <span dir="ltr" className="font-mono">
                      {c.consumableMeta
                        ? `${c.consumableMeta.linearMeters.toFixed(2)} m`
                        : `${c.finishedDims.heightMm} mm`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {independentAccessoryItems.length > 0 && (
            <div data-testid="bom-accessories-section" className="space-y-1">
              <div className="text-[10px] font-medium text-violet-300">
                قطعات و اکسسوری‌های مستقل ({independentAccessoryItems.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {independentAccessoryItems.map(a => (
                  <div
                    key={a.partId}
                    className="rounded border border-violet-500/35 bg-violet-500/10 px-2 py-1 text-[10px] text-violet-200"
                  >
                    {a.partName} ({a.bomKind}) ·{' '}
                    <span dir="ltr" className="font-mono">
                      {a.finishedDims.widthMm}×{a.finishedDims.heightMm}mm
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
