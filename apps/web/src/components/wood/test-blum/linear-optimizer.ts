/**
 * بهینه‌ساز برش خطی ۱بعدی (1D Linear Stock / Bar / Profile Cut Optimizer)
 * مناسب برای پروفیل آلومینیوم، دستگیره شاخه‌ای، لاینر LED، ریل، تاج، پاخور و الوار چوب
 */

export interface LinearPartInput {
  id?: string;
  name: string;
  lengthMm: number;
  count: number;
  material?: string;
  profileCode?: string;
  miterAngles?: string;
  notes?: string;
}

export interface LinearStockInput {
  id?: string;
  name: string;
  lengthMm: number;
  quantity?: number;
  isOffcut?: boolean;
  barcode?: string;
  shelfLocation?: string;
  price?: number;
  material?: string;
  profileCode?: string;
}

export interface LinearOptimizerOptions {
  kerfMm?: number;
  trimStartMm?: number;
  trimEndMm?: number;
  minReusableRemnantMm?: number;
  useOffcutsFirst?: boolean;
  strategy?: 'auto' | 'ffd' | 'bfd' | 'best_subset';
}

export interface LinearCutPlacement {
  partId: string;
  baseId?: string;
  pieceIndex: number;
  name: string;
  lengthMm: number;
  startMm: number;
  endMm: number;
  stopGaugeMm: number;
  miterAngles?: string;
  notes?: string;
}

export interface LinearBarResult {
  barNumber: number | string;
  stockId?: string;
  stockName: string;
  stockLengthMm: number;
  isOffcut: boolean;
  barcode?: string;
  shelfLocation?: string;
  trimStartMm: number;
  trimEndMm: number;
  kerfMm: number;
  cuts: LinearCutPlacement[];
  usedLengthMm: number;
  kerfLossMm: number;
  trimLossMm: number;
  remnantMm: number;
  isReusableRemnant: boolean;
  efficiency: number;
  cuttingSteps: string[];
}

export interface LinearUnplacedPart {
  part: LinearPartInput;
  reason: string;
}

export interface LinearMaterialGroup {
  groupKey: string;
  materialLabel: string;
  bars: LinearBarResult[];
  unplacedParts: LinearUnplacedPart[];
  totalBarsCount: number;
  newBarsCount: number;
  offcutBarsCount: number;
  totalPartsPlaced: number;
  totalStockMeters: number;
  totalUsedMeters: number;
  totalWasteMeters: number;
  reusableRemnants: Array<{ barNumber: number | string; lengthMm: number; materialLabel: string }>;
  overallEfficiency: number;
  winningStrategy: 'ffd' | 'bfd' | 'best_subset';
}

export interface LinearOptimizationResult {
  groups: LinearMaterialGroup[];
  grandTotalBars: number;
  grandNewBars: number;
  grandOffcutBars: number;
  grandTotalParts: number;
  grandTotalStockMeters: number;
  grandTotalUsedMeters: number;
  grandTotalWasteMeters: number;
  overallEfficiency: number;
}

interface ExpandedLinearPiece {
  partId: string;
  baseId?: string;
  pieceIndex: number;
  name: string;
  lengthMm: number;
  materialLabel: string;
  miterAngles?: string;
  notes?: string;
}

interface OpenBar {
  stock: LinearStockInput;
  isOffcut: boolean;
  usableStart: number;
  cursor: number;
  usableEnd: number;
  kerfMm: number;
  trimStartMm: number;
  trimEndMm: number;
  cuts: LinearCutPlacement[];
  kerfLossMm: number;
}

function remainingSpace(bar: OpenBar): number {
  return bar.usableEnd - bar.cursor;
}

function canFitPiece(bar: OpenBar, lengthMm: number): boolean {
  const needed = bar.cuts.length === 0 ? lengthMm : bar.kerfMm + lengthMm;
  return remainingSpace(bar) >= needed - 1e-6;
}

function addPieceToBar(bar: OpenBar, piece: ExpandedLinearPiece): void {
  const gap = bar.cuts.length === 0 ? 0 : bar.kerfMm;
  const startMm = Number((bar.cursor + gap).toFixed(2));
  const endMm = Number((startMm + piece.lengthMm).toFixed(2));
  bar.kerfLossMm += gap;
  bar.cursor = endMm;
  bar.cuts.push({
    partId: piece.partId,
    baseId: piece.baseId,
    pieceIndex: piece.pieceIndex,
    name: piece.name,
    lengthMm: piece.lengthMm,
    startMm,
    endMm,
    stopGaugeMm: piece.lengthMm,
    miterAngles: piece.miterAngles,
    notes: piece.notes,
  });
}

function createOpenBar(
  stock: LinearStockInput,
  kerfMm: number,
  trimStartMm: number,
  trimEndMm: number,
): OpenBar {
  const tStart = stock.isOffcut ? 0 : trimStartMm;
  const tEnd = stock.isOffcut ? 0 : trimEndMm;
  return {
    stock,
    isOffcut: Boolean(stock.isOffcut),
    usableStart: tStart,
    cursor: tStart,
    usableEnd: Math.max(tStart, stock.lengthMm - tEnd),
    kerfMm,
    trimStartMm: tStart,
    trimEndMm: tEnd,
    cuts: [],
    kerfLossMm: 0,
  };
}

/**
 * یافتن بهترین زیرمجموعه قطعات باقیمانده که بیشترین طول شاخه را پر کند (Bounded 1D Knapsack DP)
 */
function pickBestSubsetForCapacity(
  pieces: ExpandedLinearPiece[],
  capacityMm: number,
  kerfMm: number,
): number[] {
  if (pieces.length === 0 || capacityMm <= 0) return [];
  const cap = Math.floor(capacityMm + kerfMm);
  const scale = cap > 12000 ? 5 : 1; // مقیاس‌بندی ایمن برای حفظ سرعت در شاخه‌های بلند
  const scaledCap = Math.floor(cap / scale);

  // آرایه DP: بیشترین طول مفید قطعه قابل جای‌گذاری
  const dp = new Int32Array(scaledCap + 1).fill(-1);
  const parentPrev = new Int32Array(scaledCap + 1).fill(-1);
  const parentItem = new Int32Array(scaledCap + 1).fill(-1);
  dp[0] = 0;

  for (let idx = 0; idx < pieces.length; idx++) {
    const len = pieces[idx].lengthMm;
    const cost = Math.ceil((len + kerfMm) / scale);
    if (cost > scaledCap || cost <= 0) continue;

    for (let w = scaledCap; w >= cost; w--) {
      if (dp[w - cost] !== -1) {
        const candidateVal = dp[w - cost] + Math.round(len);
        if (candidateVal > dp[w]) {
          dp[w] = candidateVal;
          parentPrev[w] = w - cost;
          parentItem[w] = idx;
        }
      }
    }
  }

  let bestW = 0;
  let bestVal = 0;
  for (let w = 1; w <= scaledCap; w++) {
    if (dp[w] > bestVal) {
      bestVal = dp[w];
      bestW = w;
    }
  }

  if (bestVal === 0) return [];

  const chosen: number[] = [];
  const used = new Set<number>();
  let cur = bestW;
  while (cur > 0 && parentItem[cur] !== -1) {
    const itemIdx = parentItem[cur];
    if (!used.has(itemIdx)) {
      chosen.push(itemIdx);
      used.add(itemIdx);
    }
    cur = parentPrev[cur];
  }

  // راستی‌آزمایی دقیق مجموع طول + kerf بدون خطای گردشدن مقیاس
  chosen.sort((a, b) => pieces[b].lengthMm - pieces[a].lengthMm);
  const verified: number[] = [];
  let sum = 0;
  for (const idx of chosen) {
    const gap = verified.length === 0 ? 0 : kerfMm;
    if (sum + gap + pieces[idx].lengthMm <= capacityMm + 1e-6) {
      sum += gap + pieces[idx].lengthMm;
      verified.push(idx);
    }
  }
  return verified;
}

function solveGroupWithStrategy(
  pieces: ExpandedLinearPiece[],
  stockPool: LinearStockInput[],
  strategy: 'ffd' | 'bfd' | 'best_subset',
  opts: Required<Pick<LinearOptimizerOptions, 'kerfMm' | 'trimStartMm' | 'trimEndMm' | 'useOffcutsFirst'>>,
): { openBars: OpenBar[]; unplaced: LinearUnplacedPart[] } {
  const sortedPieces = [...pieces].sort((a, b) => b.lengthMm - a.lengthMm);
  const remainingStockCounts = new Map<number, number>();
  stockPool.forEach((s, idx) => {
    remainingStockCounts.set(idx, s.quantity != null ? Math.max(0, s.quantity) : Infinity);
  });

  const offcutIndices = stockPool
    .map((s, idx) => ({ s, idx }))
    .filter((e) => e.s.isOffcut)
    .sort((a, b) => a.s.lengthMm - b.s.lengthMm);
  const newIndices = stockPool
    .map((s, idx) => ({ s, idx }))
    .filter((e) => !e.s.isOffcut)
    .sort((a, b) => b.s.lengthMm - a.s.lengthMm);

  const openBars: OpenBar[] = [];
  const unplaced: LinearUnplacedPart[] = [];

  if (strategy === 'best_subset' && sortedPieces.length <= 250) {
    const pool = [...sortedPieces];

    // ۱. ابتدا شاخه‌های پرتی را در صورت مفید بودن پر کن
    if (opts.useOffcutsFirst) {
      for (const { s, idx } of offcutIndices) {
        if (pool.length === 0) break;
        const avail = remainingStockCounts.get(idx) ?? 0;
        if (avail <= 0) continue;
        const cap = s.lengthMm;
        const chosenIndices = pickBestSubsetForCapacity(pool, cap, opts.kerfMm);
        if (chosenIndices.length === 0) continue;
        const bar = createOpenBar(s, opts.kerfMm, opts.trimStartMm, opts.trimEndMm);
        const chosenSet = new Set(chosenIndices);
        chosenIndices.forEach((ci) => addPieceToBar(bar, pool[ci]));
        openBars.push(bar);
        remainingStockCounts.set(idx, avail - 1);
        for (let i = pool.length - 1; i >= 0; i--) {
          if (chosenSet.has(i)) pool.splice(i, 1);
        }
      }
    }

    // ۲. سپس شاخه‌های نو را با ترکیب بهینه پر کن
    while (pool.length > 0) {
      const lead = pool[0];
      let chosenStockIdx = -1;
      for (const { s, idx } of newIndices) {
        const avail = remainingStockCounts.get(idx) ?? 0;
        if (avail <= 0) continue;
        const usableLen = s.lengthMm - opts.trimStartMm - opts.trimEndMm;
        if (usableLen >= lead.lengthMm) {
          chosenStockIdx = idx;
          break;
        }
      }

      if (chosenStockIdx === -1) {
        unplaced.push({
          part: {
            id: lead.baseId || lead.partId,
            name: lead.name,
            lengthMm: lead.lengthMm,
            count: 1,
            material: lead.materialLabel,
          },
          reason: `طول قطعه (${lead.lengthMm} mm) از طول مفید تمام شاخه‌های موجود بیشتر است.`,
        });
        pool.shift();
        continue;
      }

      const stock = stockPool[chosenStockIdx];
      const bar = createOpenBar(stock, opts.kerfMm, opts.trimStartMm, opts.trimEndMm);
      const chosenIndices = pickBestSubsetForCapacity(
        pool,
        bar.usableEnd - bar.usableStart,
        opts.kerfMm,
      );
      const chosenSet = new Set(chosenIndices);
      if (chosenIndices.length === 0) {
        addPieceToBar(bar, pool[0]);
        pool.shift();
      } else {
        chosenIndices.forEach((ci) => addPieceToBar(bar, pool[ci]));
        for (let i = pool.length - 1; i >= 0; i--) {
          if (chosenSet.has(i)) pool.splice(i, 1);
        }
      }
      openBars.push(bar);
      remainingStockCounts.set(chosenStockIdx, (remainingStockCounts.get(chosenStockIdx) ?? 1) - 1);
    }

    return { openBars, unplaced };
  }

  // FFD و BFD
  for (const piece of sortedPieces) {
    let targetBar: OpenBar | null = null;

    if (strategy === 'bfd') {
      let minAfter = Infinity;
      for (const bar of openBars) {
        if (!canFitPiece(bar, piece.lengthMm)) continue;
        const remAfter =
          remainingSpace(bar) - (bar.cuts.length === 0 ? piece.lengthMm : opts.kerfMm + piece.lengthMm);
        if (remAfter < minAfter) {
          minAfter = remAfter;
          targetBar = bar;
        }
      }
    } else {
      for (const bar of openBars) {
        if (canFitPiece(bar, piece.lengthMm)) {
          targetBar = bar;
          break;
        }
      }
    }

    if (targetBar) {
      addPieceToBar(targetBar, piece);
      continue;
    }

    // باز کردن پرتی مناسب قبل از شاخه نو
    let opened = false;
    if (opts.useOffcutsFirst) {
      for (const { s, idx } of offcutIndices) {
        const avail = remainingStockCounts.get(idx) ?? 0;
        if (avail <= 0) continue;
        if (s.lengthMm >= piece.lengthMm) {
          const bar = createOpenBar(s, opts.kerfMm, opts.trimStartMm, opts.trimEndMm);
          addPieceToBar(bar, piece);
          openBars.push(bar);
          remainingStockCounts.set(idx, avail - 1);
          opened = true;
          break;
        }
      }
    }
    if (opened) continue;

    for (const { s, idx } of newIndices) {
      const avail = remainingStockCounts.get(idx) ?? 0;
      if (avail <= 0) continue;
      const usableLen = s.lengthMm - opts.trimStartMm - opts.trimEndMm;
      if (usableLen >= piece.lengthMm) {
        const bar = createOpenBar(s, opts.kerfMm, opts.trimStartMm, opts.trimEndMm);
        addPieceToBar(bar, piece);
        openBars.push(bar);
        remainingStockCounts.set(idx, avail - 1);
        opened = true;
        break;
      }
    }

    if (!opened) {
      unplaced.push({
        part: {
          id: piece.baseId || piece.partId,
          name: piece.name,
          lengthMm: piece.lengthMm,
          count: 1,
          material: piece.materialLabel,
        },
        reason: `طول قطعه (${piece.lengthMm} mm) از طول مفید شاخه‌های موجود بیشتر است.`,
      });
    }
  }

  return { openBars, unplaced };
}

function scoreLinearOutcome(res: { openBars: OpenBar[]; unplaced: LinearUnplacedPart[] }): number {
  const newBars = res.openBars.filter((b) => !b.isOffcut).length;
  const totalLen = res.openBars.reduce((s, b) => s + b.stock.lengthMm, 0);
  const usedLen = res.openBars.reduce(
    (s, b) => s + b.cuts.reduce((cs, c) => cs + c.lengthMm, 0),
    0,
  );
  const wasteLen = Math.max(0, totalLen - usedLen);
  return res.unplaced.length * 100_000_000 + newBars * 1_000_000 + wasteLen;
}

/**
 * بهینه‌ساز چنداستراتژی برش خطی ۱بعدی شاخه‌ای
 */
export function optimize1DLinear(
  parts: LinearPartInput[],
  stockBars: LinearStockInput[] = [{ id: 'std-6000', name: 'شاخه استاندارد ۶ متری', lengthMm: 6000 }],
  options: LinearOptimizerOptions = {},
): LinearOptimizationResult {
  const kerfMm = options.kerfMm ?? 3;
  const trimStartMm = options.trimStartMm ?? 10;
  const trimEndMm = options.trimEndMm ?? 0;
  const minReusableRemnantMm = options.minReusableRemnantMm ?? 300;
  const useOffcutsFirst = options.useOffcutsFirst ?? true;
  const strategyOpt = options.strategy ?? 'auto';

  const safeStockPool: LinearStockInput[] =
    stockBars.length > 0
      ? stockBars
      : [{ id: 'std-6000', name: 'شاخه استاندارد ۶ متری', lengthMm: 6000 }];

  const groupsMap = new Map<string, ExpandedLinearPiece[]>();

  (parts || []).forEach((part, rowIdx) => {
    const label = String(part.profileCode || part.material || 'پروفیل و مقطع عمومی').trim();
    const qty = Math.max(1, Math.floor(Number(part.count) || 1));
    if (!groupsMap.has(label)) groupsMap.set(label, []);
    const arr = groupsMap.get(label)!;
    for (let i = 1; i <= qty; i++) {
      arr.push({
        partId: `${part.id || `lin-${rowIdx + 1}`}-${i}`,
        baseId: part.id || `lin-${rowIdx + 1}`,
        pieceIndex: i,
        name: part.name || `قطعه ${rowIdx + 1}`,
        lengthMm: Number(part.lengthMm) || 0,
        materialLabel: label,
        miterAngles: part.miterAngles,
        notes: part.notes,
      });
    }
  });

  const strategies: Array<'ffd' | 'bfd' | 'best_subset'> =
    strategyOpt === 'auto' ? ['ffd', 'bfd', 'best_subset'] : [strategyOpt];

  const groups: LinearMaterialGroup[] = [];
  let grandTotalBars = 0;
  let grandNewBars = 0;
  let grandOffcutBars = 0;
  let grandTotalParts = 0;
  let grandTotalStockMeters = 0;
  let grandTotalUsedMeters = 0;

  groupsMap.forEach((groupPieces, label) => {
    const matchingStocks = safeStockPool.filter(
      (s) =>
        (!s.profileCode && !s.material) ||
        String(s.profileCode || s.material).trim() === label,
    );
    const pool = matchingStocks.length > 0 ? matchingStocks : safeStockPool;

    let bestOutcome = solveGroupWithStrategy(groupPieces, pool, strategies[0], {
      kerfMm,
      trimStartMm,
      trimEndMm,
      useOffcutsFirst,
    });
    let winningStrategy = strategies[0];
    let bestScore = scoreLinearOutcome(bestOutcome);

    for (let i = 1; i < strategies.length; i++) {
      const cand = solveGroupWithStrategy(groupPieces, pool, strategies[i], {
        kerfMm,
        trimStartMm,
        trimEndMm,
        useOffcutsFirst,
      });
      const sc = scoreLinearOutcome(cand);
      if (sc < bestScore) {
        bestScore = sc;
        bestOutcome = cand;
        winningStrategy = strategies[i];
      }
    }

    const bars: LinearBarResult[] = [];
    const reusableRemnants: LinearMaterialGroup['reusableRemnants'] = [];
    let newBarsCount = 0;
    let offcutBarsCount = 0;
    let totalUsedMm = 0;
    let totalStockMm = 0;
    let totalPartsPlaced = 0;

    bestOutcome.openBars.forEach((ob, idx) => {
      if (ob.isOffcut) offcutBarsCount++;
      else newBarsCount++;

      const usedLengthMm = Number(ob.cuts.reduce((s, c) => s + c.lengthMm, 0).toFixed(2));
      const trimLossMm = ob.trimStartMm + ob.trimEndMm;
      const remnantMm = Math.max(0, Number((ob.usableEnd - ob.cursor).toFixed(2)));
      const isReusableRemnant = remnantMm >= minReusableRemnantMm;
      const barNumber = ob.isOffcut
        ? ob.stock.barcode
          ? `پرتی ${ob.stock.barcode}`
          : `پرتی #${offcutBarsCount}`
        : idx + 1;

      if (isReusableRemnant) {
        reusableRemnants.push({ barNumber, lengthMm: remnantMm, materialLabel: label });
      }

      const cuttingSteps: string[] = [];
      if (ob.trimStartMm > 0) {
        cuttingSteps.push(`برش سرتاسری سر شاخه (Trim): ${ob.trimStartMm} mm`);
      }
      ob.cuts.forEach((c, cIdx) => {
        const miterTxt = c.miterAngles ? ` [${c.miterAngles}]` : '';
        cuttingSteps.push(
          `برش ${cIdx + 1}: گونیا روی ${c.stopGaugeMm} mm → «${c.name}»${miterTxt}`,
        );
      });
      if (remnantMm > 0) {
        cuttingSteps.push(
          isReusableRemnant
            ? `باقیمانده قابل استفاده: ${remnantMm} mm (ذخیره در انبار شاخه)`
            : `ضایعات انتهای شاخه: ${remnantMm} mm`,
        );
      }

      bars.push({
        barNumber,
        stockId: ob.stock.id,
        stockName: ob.stock.name,
        stockLengthMm: ob.stock.lengthMm,
        isOffcut: ob.isOffcut,
        barcode: ob.stock.barcode,
        shelfLocation: ob.stock.shelfLocation,
        trimStartMm: ob.trimStartMm,
        trimEndMm: ob.trimEndMm,
        kerfMm: ob.kerfMm,
        cuts: ob.cuts,
        usedLengthMm,
        kerfLossMm: Number(ob.kerfLossMm.toFixed(2)),
        trimLossMm,
        remnantMm,
        isReusableRemnant,
        efficiency: ob.stock.lengthMm > 0 ? Number(((usedLengthMm / ob.stock.lengthMm) * 100).toFixed(1)) : 0,
        cuttingSteps,
      });

      totalUsedMm += usedLengthMm;
      totalStockMm += ob.stock.lengthMm;
      totalPartsPlaced += ob.cuts.length;
    });

    const totalStockMeters = Number((totalStockMm / 1000).toFixed(3));
    const totalUsedMeters = Number((totalUsedMm / 1000).toFixed(3));
    const totalWasteMeters = Number(Math.max(0, totalStockMeters - totalUsedMeters).toFixed(3));

    groups.push({
      groupKey: label,
      materialLabel: label,
      bars,
      unplacedParts: bestOutcome.unplaced,
      totalBarsCount: bars.length,
      newBarsCount,
      offcutBarsCount,
      totalPartsPlaced,
      totalStockMeters,
      totalUsedMeters,
      totalWasteMeters,
      reusableRemnants,
      overallEfficiency: totalStockMm > 0 ? Number(((totalUsedMm / totalStockMm) * 100).toFixed(1)) : 0,
      winningStrategy,
    });

    grandTotalBars += bars.length;
    grandNewBars += newBarsCount;
    grandOffcutBars += offcutBarsCount;
    grandTotalParts += totalPartsPlaced;
    grandTotalStockMeters += totalStockMeters;
    grandTotalUsedMeters += totalUsedMeters;
  });

  const grandTotalWasteMeters = Number(Math.max(0, grandTotalStockMeters - grandTotalUsedMeters).toFixed(3));

  return {
    groups,
    grandTotalBars,
    grandNewBars,
    grandOffcutBars,
    grandTotalParts,
    grandTotalStockMeters: Number(grandTotalStockMeters.toFixed(3)),
    grandTotalUsedMeters: Number(grandTotalUsedMeters.toFixed(3)),
    grandTotalWasteMeters,
    overallEfficiency:
      grandTotalStockMeters > 0
        ? Number(((grandTotalUsedMeters / grandTotalStockMeters) * 100).toFixed(1))
        : 0,
  };
}

export function build1DCutListCsv(result: LinearOptimizationResult): string {
  const headers = [
    'MaterialGroup',
    'BarNumber',
    'StockName',
    'StockLength_mm',
    'IsOffcut',
    'CutStep',
    'PartName',
    'CutLength_mm',
    'Start_mm',
    'End_mm',
    'BarRemnant_mm',
    'BarEfficiency_%',
  ];
  const rows: string[][] = [];

  for (const g of result.groups) {
    for (const bar of g.bars) {
      bar.cuts.forEach((c, idx) => {
        rows.push([
          `"${g.materialLabel.replace(/"/g, '""')}"`,
          `"${bar.barNumber}"`,
          `"${bar.stockName.replace(/"/g, '""')}"`,
          String(bar.stockLengthMm),
          bar.isOffcut ? 'YES' : 'NO',
          String(idx + 1),
          `"${c.name.replace(/"/g, '""')}"`,
          String(c.lengthMm),
          String(c.startMm),
          String(c.endMm),
          String(bar.remnantMm),
          String(bar.efficiency),
        ]);
      });
    }
  }

  return '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
}
